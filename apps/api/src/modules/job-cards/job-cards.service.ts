// Job card rules (PS-11 to PS-13): an operator starts only a job on their own calendar, finishes it once with
// the meter, stuck time and area, adds a finished-field photo, and the farmer confirms or disputes on the
// operator's phone. The database holds the hard rules (meters in order, stuck time explained, evidence before
// confirmation); this service gives each of them a clear answer and a status.

import path from 'node:path';
import type {
  JobCardDisputeInput,
  JobCardFinishInput,
  JobCardItem,
  JobCardPhotoItem,
  JobCardStartInput,
  JobListQuery,
  OperatorJob,
  PageResult,
  UserRole,
} from '@dharti/shared';
import { MAX_JOB_PHOTOS, createPageResult } from '@dharti/shared';
import type { Notifier } from '../../lib/events.ts';
import { HttpError } from '../../lib/http-error.ts';
import { logger } from '../../lib/logger.ts';
import { resolveMoment } from '../../lib/moment.ts';
import { CONTENT_TYPES, detectImage, type ImageKind, type PhotoStorage } from '../../lib/uploads.ts';
import type { AddPhotoResult, JobCardsStore, OwnedJobCard } from './job-cards.queries.ts';

export const JOB_CARD_CHANGED = 'job-card.changed';

const START_TIME = { field: 'startedAt', code: 'BAD_START_TIME', subject: 'start' };
const END_TIME = { field: 'endedAt', code: 'BAD_END_TIME', subject: 'end' };
const PHOTO_FOLDER = 'job-cards';

export interface Actor {
  id: number;
  role: UserRole;
}

type PhotoPage = Pick<JobListQuery, 'page' | 'pageSize'>;

export interface PhotoFile {
  path: string;
  contentType: string;
}

export interface JobCardsService {
  listJobs(actor: Actor, query: JobListQuery): Promise<PageResult<OperatorJob>>;
  start(actor: Actor, input: JobCardStartInput): Promise<JobCardItem>;
  get(actor: Actor, id: number): Promise<JobCardItem>;
  finish(actor: Actor, id: number, input: JobCardFinishInput): Promise<JobCardItem>;
  savePhoto(actor: Actor, id: number, bytes: Buffer): Promise<JobCardPhotoItem>;
  removePhoto(actor: Actor, id: number, photoId: number): Promise<void>;
  listPhotos(actor: Actor, id: number, page: PhotoPage): Promise<PageResult<JobCardPhotoItem>>;
  photoFile(actor: Actor, id: number, photoId: number): Promise<PhotoFile>;
  confirm(actor: Actor, id: number): Promise<JobCardItem>;
  dispute(actor: Actor, id: number, input: JobCardDisputeInput): Promise<JobCardItem>;
}

/** "1204.5" becomes 12045, so readings compare exactly. */
const toTenths = (reading: string): number => Math.round(Number(reading) * 10);

const handled = (code: string, message: string) => new HttpError(409, message, undefined, code);
const disputedPhotos = () =>
  handled('JOB_DISPUTED', 'The farmer disputed this job, so its photos stay as evidence for the office');

export function createJobCardsService(
  store: JobCardsStore,
  storage: PhotoStorage,
  notify: Notifier,
  now: () => Date = () => new Date(),
  offerStrawReaper?: (bookingId: number) => Promise<unknown>,
  /** The farmer a login belongs to. Without it no farmer can open a job card. */
  findFarmerId?: (userId: number) => Promise<number | undefined>,
): JobCardsService {
  // The change is already saved when we announce it, so a failed announcement is logged, not returned.
  async function announce(card: { id: number; bookingId: number }): Promise<void> {
    try {
      await notify({ name: JOB_CARD_CHANGED, data: { id: card.id, bookingId: card.bookingId } });
    } catch (error) {
      logger.warn('Could not announce a job card change', { id: card.id, error: String(error) });
    }
  }

  async function mayOpen(actor: Actor, card: OwnedJobCard): Promise<boolean> {
    if (actor.role === 'operator') return card.operatorId === actor.id;
    if (actor.role === 'farmer') return (await findFarmerId?.(actor.id)) === card.farmerId;
    return true;
  }

  // An operator sees only their own cards and a farmer only the work done for them; for anyone else's the
  // answer is "not found", never "not yours".
  async function load(actor: Actor, id: number): Promise<OwnedJobCard> {
    const card = await store.findCard(id);
    if (!card || !(await mayOpen(actor, card))) throw new HttpError(404, 'Job card not found');
    return card;
  }

  async function reload(actor: Actor, id: number): Promise<JobCardItem> {
    const card = await load(actor, id);
    await announce(card);
    return card;
  }

  return {
    async listJobs(actor, query) {
      // An operator can only ever ask for their own day, whatever operatorId they send.
      const filter = {
        operatorId: actor.role === 'operator' ? actor.id : query.operatorId,
        date: query.date,
      };
      const [items, total] = await Promise.all([store.listJobs(filter, query), store.countJobs(filter)]);
      return createPageResult(items, total, query);
    },

    async start(actor, input) {
      const result = await store.startCard({
        bookingId: input.bookingId,
        operatorId: actor.id,
        startedAt: resolveMoment(input.startedAt, now(), START_TIME),
        hourMeterStart: input.hourMeterStart,
        ...(input.clientUuid ? { clientUuid: input.clientUuid } : {}),
      });
      // "Not assigned" covers a booking that does not exist, is not this operator's, or was cancelled or
      // reassigned a moment ago; none of them says anything about other people's jobs.
      if (result.outcome === 'not_assigned') throw new HttpError(404, 'Job not found');
      if (result.outcome === 'uuid_taken')
        throw handled('CLIENT_UUID_TAKEN', 'This offline id was already used for another job');
      if (result.outcome === 'already_started')
        throw handled('JOB_STARTED', 'This job has already been started');
      return reload(actor, result.id);
    },

    async get(actor, id) {
      return load(actor, id);
    },

    async finish(actor, id, input) {
      const card = await load(actor, id);
      if (card.farmerConfirmedAt) throw handled('JOB_CONFIRMED', 'The farmer has already confirmed this job');
      if (card.endedAt) throw handled('JOB_FINISHED', 'This job has already been finished');
      const endedAt = resolveMoment(input.endedAt, now(), END_TIME);
      if (endedAt <= new Date(card.startedAt)) {
        const message = 'The end time must be after the start time';
        throw new HttpError(400, message, { endedAt: message }, 'BAD_END_TIME');
      }
      // Meters have one decimal, so compare in tenths. Several database checks fail when the end is below the
      // start; this names the real mistake instead of whichever check the database happens to report first.
      if (toTenths(input.hourMeterEnd) < toTenths(card.hourMeterStart)) {
        const message = 'The end reading cannot be lower than the start reading';
        throw new HttpError(400, message, { hourMeterEnd: message }, 'METER_ORDER');
      }
      const saved = await store.finishCard(id, {
        endedAt,
        hourMeterEnd: input.hourMeterEnd,
        downtimeMinutes: input.downtimeMinutes,
        downtimeReason: input.downtimeMinutes > 0 ? (input.downtimeReason ?? null) : null,
        areaCoveredAcres: input.areaCoveredAcres,
      });
      if (!saved) throw handled('JOB_FINISHED', 'This job has already been finished');
      const finished = await reload(actor, id);
      if (offerStrawReaper) {
        try {
          await offerStrawReaper(card.bookingId);
        } catch (error) {
          if (!(error instanceof HttpError) || error.code !== 'NOT_A_HARVEST') {
            logger.warn('Could not create the straw reaper follow-up', {
              bookingId: card.bookingId,
              error: String(error),
            });
          }
        }
      }
      return finished;
    },

    async savePhoto(actor, id, bytes) {
      const card = await load(actor, id);
      if (card.farmerConfirmedAt) throw handled('JOB_CONFIRMED', 'The farmer has already confirmed this job');
      // What the file really is comes from its first bytes, never from the name or type the phone sent.
      const kind = detectImage(bytes);
      if (!kind) {
        const message = 'The photo must be a JPEG, PNG or WebP image';
        throw new HttpError(400, message, { photo: message }, 'BAD_PHOTO');
      }
      const stored = await storage.save(PHOTO_FOLDER, String(id), bytes, kind);
      let result: AddPhotoResult;
      try {
        result = await store.addPhoto({ jobCardId: id, photoPath: stored, uploadedBy: actor.id });
      } catch (error) {
        await storage.remove(stored).catch(() => undefined);
        throw error;
      }
      if (result.outcome !== 'added') {
        await storage.remove(stored);
        throw result.outcome === 'confirmed'
          ? handled('JOB_CONFIRMED', 'The farmer has already confirmed this job')
          : handled('TOO_MANY_PHOTOS', `A job can have ${MAX_JOB_PHOTOS} photos at most`);
      }
      await announce(card);
      return result.photo;
    },

    async removePhoto(actor, id, photoId) {
      const card = await load(actor, id);
      if (card.farmerConfirmedAt) throw handled('JOB_CONFIRMED', 'The farmer has already confirmed this job');
      if (card.farmerDisputeNote !== null) throw disputedPhotos();
      const result = await store.removePhoto({ jobCardId: id, photoId, actor });
      if (result.outcome === 'confirmed')
        throw handled('JOB_CONFIRMED', 'The farmer has already confirmed this job');
      if (result.outcome === 'disputed') throw disputedPhotos();
      if (result.outcome === 'not_found') throw new HttpError(404, 'Photo not found');
      // The row is gone for good; a file that cannot be deleted now is only wasted space, so it is not returned.
      await storage.remove(result.photoPath).catch((error: unknown) => {
        logger.warn('Could not delete a removed photo file', { id, error: String(error) });
      });
      await announce(card);
    },

    async listPhotos(actor, id, page) {
      await load(actor, id);
      const [items, total] = await Promise.all([store.listPhotos(id, page), store.countPhotos(id)]);
      return createPageResult(items, total, page);
    },

    async photoFile(actor, id, photoId) {
      await load(actor, id);
      const stored = await store.findPhotoPath(id, photoId);
      const file = stored ? storage.resolve(stored) : null;
      if (!stored || !file) throw new HttpError(404, 'Photo not found');
      const kind = path.extname(stored).slice(1) as ImageKind;
      return { path: file, contentType: CONTENT_TYPES[kind] ?? 'application/octet-stream' };
    },

    async confirm(actor, id) {
      const card = await load(actor, id);
      if (card.farmerConfirmedAt) throw handled('JOB_CONFIRMED', 'The farmer has already confirmed this job');
      // The database refuses confirmation until the job has end readings and a photo (confirm_needs_evidence).
      if (!(await store.confirmCard(id, actor)))
        throw handled('JOB_CONFIRMED', 'The farmer has already confirmed this job');
      return reload(actor, id);
    },

    async dispute(actor, id, input) {
      const card = await load(actor, id);
      if (card.farmerConfirmedAt) throw handled('JOB_CONFIRMED', 'The farmer has already confirmed this job');
      if (!card.endedAt) throw handled('JOB_NOT_FINISHED', 'Finish the job before the farmer disputes it');
      if (!(await store.disputeCard(id, input.note, actor)))
        throw handled('JOB_CONFIRMED', 'The farmer has already confirmed this job');
      return reload(actor, id);
    },
  };
}
