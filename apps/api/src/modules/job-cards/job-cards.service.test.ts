// Proves the job card rules without a database: an operator touches only their own job, a job is finished once,
// a photo is judged by its bytes, and confirmation or a dispute is refused once the farmer has confirmed.

import { describe, expect, it, vi } from 'vitest';
import type { PhotoStorage } from '../../lib/uploads.ts';
import type { JobCardsStore, OwnedJobCard } from './job-cards.queries.ts';
import { JOB_CARD_CHANGED, createJobCardsService, type Actor } from './job-cards.service.ts';

const NOW = new Date('2026-12-19T10:00:00.000Z');
const suresh: Actor = { id: 3, role: 'operator' };
const other: Actor = { id: 4, role: 'operator' };
const staff: Actor = { id: 2, role: 'staff' };
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

function card(overrides: Partial<OwnedJobCard> = {}): OwnedJobCard {
  return {
    id: 1,
    bookingId: 1,
    machineId: 5,
    machineCode: 'TR-01',
    operatorId: 3,
    startedAt: '2026-12-19T05:00:00.000Z',
    endedAt: null,
    hourMeterStart: '1200.0',
    hourMeterEnd: null,
    downtimeMinutes: 0,
    downtimeReason: null,
    areaCoveredAcres: null,
    hasPhoto: false,
    photoCount: 0,
    farmerId: 7,
    invoiceId: null,
    farmerConfirmedAt: null,
    farmerDisputeNote: null,
    billableQuantity: null,
    billingUnit: 'hour',
    quotedRate: '1000.00',
    ...overrides,
  };
}

function fakeStore(current: OwnedJobCard | undefined = card(), overrides: Partial<JobCardsStore> = {}) {
  const store: JobCardsStore = {
    listJobs: vi.fn(async () => []),
    countJobs: async () => 0,
    findCard: async () => current,
    // The store decides who holds the assignment, in SQL; this fake gives booking 1 to operator 3 only.
    startCard: vi.fn(async ({ bookingId, operatorId }) =>
      bookingId === 1 && operatorId === 3
        ? ({ outcome: 'started', id: 1 } as const)
        : ({ outcome: 'not_assigned' } as const),
    ),
    finishCard: vi.fn(async () => true),
    addPhoto: vi.fn(async ({ jobCardId }) => ({
      outcome: 'added' as const,
      photo: { id: 5, jobCardId, takenAt: '2026-12-19T10:00:00.000Z' },
    })),
    listPhotos: vi.fn(async () => [{ id: 5, jobCardId: 1, takenAt: '2026-12-19T10:00:00.000Z' }]),
    countPhotos: async () => 1,
    findPhotoPath: async (_cardId, photoId) => (photoId === 5 ? 'job-cards/1-a.png' : undefined),
    removePhoto: vi.fn(async () => ({ outcome: 'removed' as const, photoPath: 'job-cards/1-a.png' })),
    confirmCard: vi.fn(async () => true),
    disputeCard: vi.fn(async () => true),
    ...overrides,
  };
  return store;
}

function fakeStorage(): PhotoStorage & { saved: string[]; removed: string[] } {
  const saved: string[] = [];
  const removed: string[] = [];
  return {
    saved,
    removed,
    save: async (folder, name, _bytes, kind) => {
      const stored = `${folder}/${name}-new.${kind}`;
      saved.push(stored);
      return stored;
    },
    resolve: (stored) => (stored.includes('..') ? null : `/uploads/${stored}`),
    remove: async (stored) => {
      removed.push(stored);
    },
  };
}

const build = (
  store: JobCardsStore,
  storage = fakeStorage(),
  notify = async () => {},
  offerStrawReaper?: (bookingId: number) => Promise<unknown>,
) => createJobCardsService(store, storage, notify, () => NOW, offerStrawReaper);
const finishInput = {
  hourMeterEnd: '1204.5',
  downtimeMinutes: 60,
  downtimeReason: 'Stuck in mud',
  areaCoveredAcres: '3',
};

describe('listJobs', () => {
  it('shows an operator only their own day, whatever operator they ask for', async () => {
    const store = fakeStore();
    await build(store).listJobs(suresh, { page: 1, pageSize: 20, operatorId: 4 });
    expect(store.listJobs).toHaveBeenCalledWith(
      { operatorId: 3, date: undefined },
      { page: 1, pageSize: 20, operatorId: 4 },
    );
  });

  it('lets staff choose an operator, or see every operator', async () => {
    const store = fakeStore();
    await build(store).listJobs(staff, { page: 1, pageSize: 20, operatorId: 4 });
    await build(store).listJobs(staff, { page: 1, pageSize: 20 });
    expect(vi.mocked(store.listJobs).mock.calls.map(([filter]) => filter.operatorId)).toEqual([4, undefined]);
  });
});

describe('start', () => {
  it('starts the job on the machine of its schedule, at the time given', async () => {
    const store = fakeStore();
    await build(store).start(suresh, {
      bookingId: 1,
      hourMeterStart: '1200.0',
      startedAt: '2026-12-19T05:00:00.000Z',
    });
    expect(store.startCard).toHaveBeenCalledWith({
      bookingId: 1,
      operatorId: 3,
      startedAt: new Date('2026-12-19T05:00:00.000Z'),
      hourMeterStart: '1200.0',
    });
  });

  it('starts now when no time is given', async () => {
    const store = fakeStore();
    await build(store).start(suresh, { bookingId: 1, hourMeterStart: '1200.0' });
    expect(vi.mocked(store.startCard).mock.calls[0]?.[0].startedAt).toEqual(NOW);
  });

  it('answers 404 for a job that is not on this operator’s calendar', async () => {
    await expect(
      build(fakeStore()).start(other, { bookingId: 1, hourMeterStart: '1200.0' }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('answers 404 for a booking that does not exist', async () => {
    await expect(
      build(fakeStore()).start(suresh, { bookingId: 99, hourMeterStart: '1200.0' }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('answers 409 for a job that was already started', async () => {
    const store = fakeStore(card(), {
      startCard: async () => ({ outcome: 'already_started' }),
    });
    await expect(
      build(store).start(suresh, { bookingId: 1, hourMeterStart: '1200.0' }),
    ).rejects.toMatchObject({ status: 409, code: 'JOB_STARTED' });
  });

  it('passes the offline id to the store so a repeated start finds its card', async () => {
    const store = fakeStore();
    const clientUuid = '6f1c1d0e-8f5e-4b7a-9d6e-2a4c3b1f0a9d';
    await build(store).start(suresh, { bookingId: 1, hourMeterStart: '1200.0', clientUuid });
    expect(vi.mocked(store.startCard).mock.calls[0]?.[0]).toMatchObject({ clientUuid });
    const online = fakeStore();
    await build(online).start(suresh, { bookingId: 1, hourMeterStart: '1200.0' });
    expect(vi.mocked(online.startCard).mock.calls[0]?.[0]).not.toHaveProperty('clientUuid');
  });

  it('answers 409 when the offline id belongs to another job', async () => {
    const store = fakeStore(card(), { startCard: async () => ({ outcome: 'uuid_taken' }) });
    await expect(
      build(store).start(suresh, {
        bookingId: 1,
        hourMeterStart: '1200.0',
        clientUuid: '6f1c1d0e-8f5e-4b7a-9d6e-2a4c3b1f0a9d',
      }),
    ).rejects.toMatchObject({ status: 409, code: 'CLIENT_UUID_TAKEN' });
  });

  it('answers 404 when the booking was cancelled or reassigned a moment ago', async () => {
    // The store rechecks the live assignment under a lock on the booking, so a cancel that committed first
    // comes back as "not assigned" even though the job was on the operator's screen.
    const store = fakeStore(card(), { startCard: async () => ({ outcome: 'not_assigned' }) });
    await expect(
      build(store).start(suresh, { bookingId: 1, hourMeterStart: '1200.0' }),
    ).rejects.toMatchObject({ status: 404, message: 'Job not found' });
  });

  it('refuses a start time in the future', async () => {
    await expect(
      build(fakeStore()).start(suresh, {
        bookingId: 1,
        hourMeterStart: '1200.0',
        startedAt: '2026-12-19T11:00:00.000Z',
      }),
    ).rejects.toMatchObject({ code: 'BAD_START_TIME' });
  });

  it('announces the change', async () => {
    const notify = vi.fn(async () => {});
    await build(fakeStore(), fakeStorage(), notify).start(suresh, { bookingId: 1, hourMeterStart: '1200.0' });
    expect(notify).toHaveBeenCalledWith({ name: JOB_CARD_CHANGED, data: { id: 1, bookingId: 1 } });
  });
});

describe('access', () => {
  it('answers 404, never "not yours", for another operator’s card', async () => {
    await expect(build(fakeStore()).get(other, 1)).rejects.toMatchObject({
      status: 404,
      message: 'Job card not found',
    });
  });

  it('lets staff read any card, without the photo path', async () => {
    expect(await build(fakeStore()).get(staff, 1)).not.toHaveProperty('photoPath');
  });
});

describe('finish', () => {
  it('offers a straw reaper after a job finishes', async () => {
    const offer = vi.fn(async () => ({ created: true }));
    await build(fakeStore(), undefined, undefined, offer).finish(suresh, 1, finishInput);
    expect(offer).toHaveBeenCalledWith(1);
  });

  it('saves the readings, stuck time and area with the time given', async () => {
    const store = fakeStore();
    await build(store).finish(suresh, 1, { ...finishInput, endedAt: '2026-12-19T09:55:00.000Z' });
    expect(store.finishCard).toHaveBeenCalledWith(1, {
      endedAt: new Date('2026-12-19T09:55:00.000Z'),
      hourMeterEnd: '1204.5',
      downtimeMinutes: 60,
      downtimeReason: 'Stuck in mud',
      areaCoveredAcres: '3',
    });
  });

  it('keeps no reason when nothing was stuck', async () => {
    const store = fakeStore();
    await build(store).finish(suresh, 1, {
      ...finishInput,
      downtimeMinutes: 0,
      downtimeReason: 'left over text',
    });
    expect(vi.mocked(store.finishCard).mock.calls[0]?.[1].downtimeReason).toBeNull();
  });

  it('refuses an end reading below the start, naming the field', async () => {
    await expect(
      build(fakeStore()).finish(suresh, 1, { ...finishInput, hourMeterEnd: '1199.9' }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'METER_ORDER',
      fields: { hourMeterEnd: 'The end reading cannot be lower than the start reading' },
    });
  });

  it('compares readings exactly, so 1200.0 to 1200.0 is allowed', async () => {
    await expect(
      build(fakeStore()).finish(suresh, 1, { ...finishInput, hourMeterEnd: '1200.0', downtimeMinutes: 0 }),
    ).resolves.toBeDefined();
  });

  it('refuses an end time before the start time', async () => {
    await expect(
      build(fakeStore()).finish(suresh, 1, { ...finishInput, endedAt: '2026-12-19T04:00:00.000Z' }),
    ).rejects.toMatchObject({ code: 'BAD_END_TIME' });
  });

  it('answers 409 for a job that is already finished or confirmed', async () => {
    await expect(
      build(fakeStore(card({ endedAt: '2026-12-19T09:00:00.000Z' }))).finish(suresh, 1, finishInput),
    ).rejects.toMatchObject({ status: 409, code: 'JOB_FINISHED' });
    await expect(
      build(fakeStore(card({ farmerConfirmedAt: '2026-12-19T09:30:00.000Z' }))).finish(
        suresh,
        1,
        finishInput,
      ),
    ).rejects.toMatchObject({ status: 409, code: 'JOB_CONFIRMED' });
  });

  it('answers 409 when it was finished a moment ago by another request', async () => {
    const store = fakeStore(card(), { finishCard: async () => false });
    await expect(build(store).finish(suresh, 1, finishInput)).rejects.toMatchObject({ status: 409 });
  });
});

describe('savePhoto', () => {
  it('stores a real image and records it as a photo of the card', async () => {
    const storage = fakeStorage();
    const store = fakeStore();
    const photo = await build(store, storage).savePhoto(suresh, 1, png);
    expect(storage.saved).toEqual(['job-cards/1-new.png']);
    expect(store.addPhoto).toHaveBeenCalledWith({
      jobCardId: 1,
      photoPath: 'job-cards/1-new.png',
      uploadedBy: 3,
    });
    expect(photo).toEqual({ id: 5, jobCardId: 1, takenAt: '2026-12-19T10:00:00.000Z' });
  });

  it('refuses a file that is not an image, whatever it was called', async () => {
    const storage = fakeStorage();
    await expect(
      build(fakeStore(), storage).savePhoto(suresh, 1, Buffer.from('<script>alert(1)</script>')),
    ).rejects.toMatchObject({ status: 400, code: 'BAD_PHOTO' });
    expect(storage.saved).toHaveLength(0);
  });

  it('refuses the eleventh photo and removes the file it had saved', async () => {
    const storage = fakeStorage();
    const store = fakeStore(card(), { addPhoto: async () => ({ outcome: 'limit' }) });
    await expect(build(store, storage).savePhoto(suresh, 1, png)).rejects.toMatchObject({
      status: 409,
      code: 'TOO_MANY_PHOTOS',
    });
    expect(storage.removed).toEqual(['job-cards/1-new.png']);
  });

  it('cleans up the new file when the card was confirmed meanwhile', async () => {
    const storage = fakeStorage();
    const store = fakeStore(card(), { addPhoto: async () => ({ outcome: 'confirmed' }) });
    await expect(build(store, storage).savePhoto(suresh, 1, png)).rejects.toMatchObject({
      status: 409,
      code: 'JOB_CONFIRMED',
    });
    expect(storage.removed).toEqual(['job-cards/1-new.png']);
  });

  it('cleans up the new file when the database fails', async () => {
    const storage = fakeStorage();
    const store = fakeStore(card(), {
      addPhoto: async () => {
        throw new Error('database down');
      },
    });
    await expect(build(store, storage).savePhoto(suresh, 1, png)).rejects.toThrow('database down');
    expect(storage.removed).toEqual(['job-cards/1-new.png']);
  });

  it('refuses a new photo after the farmer confirmed', async () => {
    await expect(
      build(fakeStore(card({ farmerConfirmedAt: '2026-12-19T09:30:00.000Z' }))).savePhoto(suresh, 1, png),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("does not let an operator add to another operator's card", async () => {
    await expect(build(fakeStore()).savePhoto(other, 1, png)).rejects.toMatchObject({ status: 404 });
  });
});

describe('removePhoto', () => {
  it("removes the photo's row and then its file", async () => {
    const storage = fakeStorage();
    const store = fakeStore();
    await build(store, storage).removePhoto(suresh, 1, 5);
    expect(store.removePhoto).toHaveBeenCalledWith({ jobCardId: 1, photoId: 5, actor: suresh });
    expect(storage.removed).toEqual(['job-cards/1-a.png']);
  });

  it('answers 404 for a photo the card does not have, and deletes no file', async () => {
    const storage = fakeStorage();
    const store = fakeStore(card(), { removePhoto: async () => ({ outcome: 'not_found' }) });
    await expect(build(store, storage).removePhoto(suresh, 1, 99)).rejects.toMatchObject({ status: 404 });
    expect(storage.removed).toHaveLength(0);
  });

  it('refuses once the farmer confirmed, before touching anything', async () => {
    const store = fakeStore(card({ farmerConfirmedAt: '2026-12-19T09:30:00.000Z' }));
    await expect(build(store).removePhoto(suresh, 1, 5)).rejects.toMatchObject({
      status: 409,
      code: 'JOB_CONFIRMED',
    });
    expect(store.removePhoto).not.toHaveBeenCalled();
  });

  it('refuses once the farmer disputed the job, so the evidence stays', async () => {
    const storage = fakeStorage();
    const store = fakeStore(card({ farmerDisputeNote: 'A corner was left' }));
    await expect(build(store, storage).removePhoto(suresh, 1, 5)).rejects.toMatchObject({
      status: 409,
      code: 'JOB_DISPUTED',
    });
    expect(store.removePhoto).not.toHaveBeenCalled();
    expect(storage.removed).toHaveLength(0);
  });

  it('refuses when the dispute came in after we looked, and keeps the file', async () => {
    const storage = fakeStorage();
    const store = fakeStore(card(), { removePhoto: async () => ({ outcome: 'disputed' }) });
    await expect(build(store, storage).removePhoto(suresh, 1, 5)).rejects.toMatchObject({
      code: 'JOB_DISPUTED',
    });
    expect(storage.removed).toHaveLength(0);
  });

  it('refuses when the card was confirmed after we looked, and keeps the file', async () => {
    const storage = fakeStorage();
    const store = fakeStore(card(), { removePhoto: async () => ({ outcome: 'confirmed' }) });
    await expect(build(store, storage).removePhoto(suresh, 1, 5)).rejects.toMatchObject({ status: 409 });
    expect(storage.removed).toHaveLength(0);
  });

  it("does not let an operator remove from another operator's card", async () => {
    const store = fakeStore();
    await expect(build(store).removePhoto(other, 1, 5)).rejects.toMatchObject({ status: 404 });
    expect(store.removePhoto).not.toHaveBeenCalled();
  });

  it('still succeeds when the file cannot be deleted', async () => {
    const storage = { ...fakeStorage(), remove: async () => Promise.reject(new Error('disk')) };
    await expect(build(fakeStore(), storage).removePhoto(suresh, 1, 5)).resolves.toBeUndefined();
  });
});

describe('listPhotos', () => {
  it('lists the photos of a card as a page', async () => {
    expect(await build(fakeStore()).listPhotos(staff, 1, { page: 1, pageSize: 20 })).toMatchObject({
      items: [{ id: 5 }],
      total: 1,
    });
  });

  it("hides another operator's photos", async () => {
    await expect(build(fakeStore()).listPhotos(other, 1, { page: 1, pageSize: 20 })).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('photoFile', () => {
  it('answers 404 for a photo the card does not have', async () => {
    await expect(build(fakeStore()).photoFile(suresh, 1, 99)).rejects.toMatchObject({ status: 404 });
  });

  it('gives the file and its type', async () => {
    expect(await build(fakeStore()).photoFile(suresh, 1, 5)).toEqual({
      path: '/uploads/job-cards/1-a.png',
      contentType: 'image/png',
    });
  });

  it('refuses a stored path that leaves the upload folder', async () => {
    const store = fakeStore(card(), { findPhotoPath: async () => '../../etc/passwd' });
    await expect(build(store).photoFile(suresh, 1, 5)).rejects.toMatchObject({ status: 404 });
  });

  it("lets staff open any card's photo", async () => {
    expect((await build(fakeStore()).photoFile(staff, 1, 5)).contentType).toBe('image/png');
  });
});

describe('confirm and dispute', () => {
  it('confirms once', async () => {
    const store = fakeStore();
    await build(store).confirm(suresh, 1);
    expect(store.confirmCard).toHaveBeenCalledWith(1, suresh);
  });

  it('refuses to confirm or dispute a confirmed job', async () => {
    const confirmed = fakeStore(card({ farmerConfirmedAt: '2026-12-19T09:30:00.000Z' }));
    await expect(build(confirmed).confirm(suresh, 1)).rejects.toMatchObject({
      status: 409,
      code: 'JOB_CONFIRMED',
    });
    await expect(build(confirmed).dispute(suresh, 1, { note: 'x' })).rejects.toMatchObject({
      status: 409,
      code: 'JOB_CONFIRMED',
    });
  });

  it('records what the farmer disagrees with', async () => {
    const store = fakeStore(card({ endedAt: '2026-12-19T09:00:00.000Z' }));
    await build(store).dispute(suresh, 1, { note: 'Corner not done' });
    expect(store.disputeCard).toHaveBeenCalledWith(1, 'Corner not done', suresh);
  });

  it('asks to finish the job before a dispute', async () => {
    const store = fakeStore();
    await expect(build(store).dispute(suresh, 1, { note: 'Corner not done' })).rejects.toMatchObject({
      status: 409,
      code: 'JOB_NOT_FINISHED',
    });
    expect(store.disputeCard).not.toHaveBeenCalled();
  });

  it('keeps another operator out', async () => {
    const store = fakeStore();
    await expect(build(store).confirm(other, 1)).rejects.toMatchObject({ status: 404 });
    expect(store.confirmCard).not.toHaveBeenCalled();
  });
});
