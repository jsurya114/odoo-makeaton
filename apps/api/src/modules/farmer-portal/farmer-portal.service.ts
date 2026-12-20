// Portal rules: who may sign up, and that a signed-in farmer reads and books only for themselves. The farmer's id
// always comes from their login, never from the request.

import { randomUUID } from 'node:crypto';
import type {
  BookingCreateInput,
  FarmerAccess,
  FarmerProfile,
  FarmerSignupInput,
  FieldCreateInput,
  FieldItem,
  PageResult,
  PortalBooking,
  PortalBookingInput,
  PortalListQuery,
} from '@dharti/shared';
import { MAX_WAITING_BOOKINGS, createPageResult, todayInIst } from '@dharti/shared';
import { announce, type Notifier } from '../../lib/announce.ts';
import { HttpError } from '../../lib/http-error.ts';
import { FARMER_CHANGED, type FarmersService } from '../farmers/farmers.service.ts';
import type { FarmerPortalStore } from './farmer-portal.queries.ts';

export interface FarmerPortalService {
  /** Asks for a login. It stays closed until the office calls the number and gives a PIN. */
  signUp(input: FarmerSignupInput): Promise<void>;
  access(farmerId: number): Promise<FarmerAccess>;
  giveAccess(farmerId: number, pin: string, officeUserId: number): Promise<FarmerAccess>;
  profile(userId: number): Promise<FarmerProfile>;
  listFields(userId: number, page: PortalListQuery): Promise<PageResult<FieldItem>>;
  addField(userId: number, input: FieldCreateInput): Promise<FieldItem>;
  listBookings(userId: number, page: PortalListQuery): Promise<PageResult<PortalBooking>>;
  getBooking(userId: number, bookingId: number): Promise<PortalBooking>;
  book(userId: number, input: PortalBookingInput): Promise<PortalBooking>;
}

export interface FarmerPortalDeps {
  store: FarmerPortalStore;
  farmers: Pick<FarmersService, 'findIdByPhone' | 'profile' | 'listFields' | 'addField'>;
  /** The booking module's own rules (rate, season, fair queue), plus a limit on waiting bookings. */
  createBooking(
    input: BookingCreateInput,
    actor: { id: number },
    limits: { maxWaiting: number },
  ): Promise<{ id: number }>;
  hashSecret(secret: string): Promise<string>;
  notify: Notifier;
  now?: () => Date;
}

export function createFarmerPortalService(deps: FarmerPortalDeps): FarmerPortalService {
  const { store, farmers, createBooking, hashSecret, notify, now = () => new Date() } = deps;

  async function ownFarmer(userId: number): Promise<number> {
    const farmerId = await store.findFarmerId(userId);
    if (farmerId === undefined)
      throw new HttpError(403, 'This login is not linked to a farmer', undefined, 'NO_FARMER');
    return farmerId;
  }

  async function access(farmerId: number): Promise<FarmerAccess> {
    const login = await store.findLogin(farmerId);
    if (!login?.isGranted) return { status: login ? 'waiting' : 'none', since: null };
    return { status: 'active', since: login.createdAt };
  }

  async function getBooking(userId: number, bookingId: number): Promise<PortalBooking> {
    const booking = await store.findBooking(await ownFarmer(userId), bookingId);
    if (!booking) throw new HttpError(404, 'Booking not found');
    return booking;
  }

  return {
    async signUp(input) {
      // We cannot prove who holds a phone, so a number with a khata is never handed out here: the office does it.
      if ((await farmers.findIdByPhone(input.phone)) !== undefined) {
        const message = 'We already have this number. Ask the office for your PIN';
        throw new HttpError(409, message, { phone: message }, 'KNOWN_FARMER');
      }
      // Nobody knows this secret: the first PIN that works is the one the office gives.
      const farmerId = await store.signUp(input, await hashSecret(randomUUID()));
      await announce(notify, { name: FARMER_CHANGED, data: { id: farmerId } });
    },

    access,

    async giveAccess(farmerId, pin, officeUserId) {
      if (!(await store.grantAccess(farmerId, await hashSecret(pin), officeUserId)))
        throw new HttpError(404, 'Farmer not found');
      await announce(notify, { name: FARMER_CHANGED, data: { id: farmerId } });
      return access(farmerId);
    },

    async profile(userId) {
      return farmers.profile(await ownFarmer(userId));
    },

    async listFields(userId, page) {
      return farmers.listFields(await ownFarmer(userId), page);
    },

    async addField(userId, input) {
      return farmers.addField(await ownFarmer(userId), input);
    },

    async listBookings(userId, page) {
      const farmerId = await ownFarmer(userId);
      const [items, total] = await Promise.all([
        store.listBookings(farmerId, page),
        store.countBookings(farmerId),
      ]);
      return createPageResult(items, total, page);
    },

    getBooking,

    async book(userId, input) {
      const farmerId = await ownFarmer(userId);
      if (input.preferredDate < todayInIst(now())) {
        const message = 'Choose today or a later day';
        throw new HttpError(400, message, { preferredDate: message }, 'PAST_DATE');
      }
      const { id } = await createBooking(
        { ...input, farmerId },
        { id: userId },
        { maxWaiting: MAX_WAITING_BOOKINGS },
      );
      await announce(notify, { name: 'queue.changed', data: { bookingId: id } });
      return getBooking(userId, id);
    },
  };
}
