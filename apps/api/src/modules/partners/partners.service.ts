// Partner rules: a partner signs up and lists their own equipment; the owner or staff approve a listing with the
// partner's share, or reject it with a reason; approved units become machines that can be booked. A partner only
// ever sees their own listings and wallet, and a payout can never be more than what the partner is owed.

import type {
  EquipmentCreateInput,
  EquipmentItem,
  EquipmentListQuery,
  MachineTypeItem,
  PageResult,
  PartnerListQuery,
  PartnerSignupInput,
  PartnerSummary,
  PayoutCreateInput,
  PayoutItem,
  Wallet,
  WalletLine,
  WalletListQuery,
} from '@dharti/shared';
import { createPageResult, formatMoney, getOffset } from '@dharti/shared';
import { announce, type Notifier } from '../../lib/announce.ts';
import { HttpError } from '../../lib/http-error.ts';
import type { SessionUser } from '../auth/auth.service.ts';
import type { PartnersStore, ReviewResult } from './partners.queries.ts';

export const PARTNER_EQUIPMENT_CHANGED = 'partner_equipment.changed';
export const PARTNER_WALLET_CHANGED = 'partner_wallet.changed';
// Approved units join the fleet, so screens that list machines refresh too.
const MACHINE_CHANGED = 'machine.changed';

export interface PartnersService {
  signUp(input: PartnerSignupInput): Promise<SessionUser>;
  listMyEquipment(partnerId: number, query: EquipmentListQuery): Promise<PageResult<EquipmentItem>>;
  addEquipment(partnerId: number, input: EquipmentCreateInput): Promise<EquipmentItem>;
  myWallet(partnerId: number): Promise<Wallet>;
  myWalletLines(partnerId: number, query: WalletListQuery): Promise<PageResult<WalletLine>>;
  myPayouts(partnerId: number, query: WalletListQuery): Promise<PageResult<PayoutItem>>;
  listEquipment(query: EquipmentListQuery): Promise<PageResult<EquipmentItem>>;
  approve(id: number, reviewerId: number, sharePercent: number): Promise<EquipmentItem>;
  reject(id: number, reviewerId: number, reason: string): Promise<EquipmentItem>;
  listPartners(query: PartnerListQuery): Promise<PageResult<PartnerSummary>>;
  /** Returns the partner's wallet after the payout. */
  recordPayout(partnerId: number, input: PayoutCreateInput, recordedBy: number): Promise<Wallet>;
}

export interface PartnersDeps {
  store: PartnersStore;
  notify: Notifier;
  hashSecret(secret: string): Promise<string>;
  /** Machine types come from the machines module, which owns them. */
  findMachineType(id: number): Promise<MachineTypeItem | undefined>;
}

const notFound = () => new HttpError(404, 'Listing not found');

export function createPartnersService({
  store,
  notify,
  hashSecret,
  findMachineType,
}: PartnersDeps): PartnersService {
  async function load(id: number): Promise<EquipmentItem> {
    const item = await store.findEquipment(id);
    if (!item) throw notFound();
    return item;
  }

  async function afterReview(id: number, result: ReviewResult): Promise<EquipmentItem> {
    if (result.outcome === 'not_found') throw notFound();
    if (result.outcome === 'reviewed')
      throw new HttpError(409, 'This listing has already been reviewed', undefined, 'ALREADY_REVIEWED');
    await announce(notify, { name: PARTNER_EQUIPMENT_CHANGED, data: { id } });
    return load(id);
  }

  async function page<T>(
    query: WalletListQuery,
    list: (limit: number, offset: number) => Promise<T[]>,
    total: () => Promise<number>,
  ): Promise<PageResult<T>> {
    const [items, count] = await Promise.all([list(query.pageSize, getOffset(query)), total()]);
    return createPageResult(items, count, query);
  }

  return {
    async signUp(input) {
      const id = await store.createPartner({
        fullName: input.fullName,
        phone: input.phone,
        passwordHash: await hashSecret(input.password),
        villageId: input.villageId ?? null,
        upiId: input.upiId ?? null,
      });
      return { id, fullName: input.fullName, role: 'partner' };
    },

    listMyEquipment: (partnerId, query) =>
      page(
        query,
        (limit, offset) => store.listEquipment({ partnerId, status: query.status }, limit, offset),
        () => store.countEquipment({ partnerId, status: query.status }),
      ),

    async addEquipment(partnerId, input) {
      const type = await findMachineType(input.machineTypeId);
      if (!type)
        throw new HttpError(
          400,
          'Choose a machine type from the list',
          { machineTypeId: 'Choose a machine type from the list' },
          'BAD_MACHINE_TYPE',
        );
      if (!type.hasEngine && (input.engineHours || input.lastServiceOn || input.lastServiceEngineHours)) {
        const message = `A ${type.name.toLowerCase()} has no engine, so no hour meter or service`;
        throw new HttpError(400, message, { engineHours: message }, 'NO_ENGINE');
      }
      const id = await store.createEquipment(partnerId, input);
      await announce(notify, { name: PARTNER_EQUIPMENT_CHANGED, data: { id } });
      return load(id);
    },

    async myWallet(partnerId) {
      const wallet = await store.wallet(partnerId);
      if (!wallet) throw new HttpError(404, 'Partner not found');
      return wallet;
    },

    myWalletLines: (partnerId, query) =>
      page(
        query,
        (limit, offset) => store.listWalletLines(partnerId, limit, offset),
        () => store.countWalletLines(partnerId),
      ),

    myPayouts: (partnerId, query) =>
      page(
        query,
        (limit, offset) => store.listPayouts(partnerId, limit, offset),
        () => store.countPayouts(partnerId),
      ),

    listEquipment: (query) =>
      page(
        query,
        (limit, offset) => store.listEquipment({ status: query.status }, limit, offset),
        () => store.countEquipment({ status: query.status }),
      ),

    async approve(id, reviewerId, sharePercent) {
      const item = await afterReview(id, await store.approve(id, reviewerId, sharePercent));
      await announce(notify, { name: MACHINE_CHANGED, data: { partnerEquipmentId: id } });
      return item;
    },

    async reject(id, reviewerId, reason) {
      return afterReview(id, await store.reject(id, reviewerId, reason));
    },

    async listPartners(query) {
      const [items, total] = await Promise.all([
        store.listPartners(query.q, query.pageSize, getOffset(query)),
        store.countPartners(query.q),
      ]);
      return createPageResult(items, total, query);
    },

    async recordPayout(partnerId, input, recordedBy) {
      const result = await store.recordPayout(partnerId, input, recordedBy);
      if (result.outcome === 'not_found') throw new HttpError(404, 'Partner not found');
      if (result.outcome === 'over_balance') {
        const message = `The partner is owed ${formatMoney(result.balance)}, so you cannot pay more`;
        throw new HttpError(409, message, { amount: message }, 'OVER_BALANCE');
      }
      await announce(notify, { name: PARTNER_WALLET_CHANGED, data: { partnerId } });
      return (await store.wallet(partnerId))!;
    },
  };
}
