// Khata exposes balances from the database view and never recalculates ledger totals.

import type { KhataListQuery } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { KhataPage, KhataRecord } from './khata.queries.ts';

export interface KhataRepository {
  list(query: KhataListQuery): Promise<KhataPage>;
  get(farmerId: number): Promise<KhataRecord | undefined>;
}

export type KhataService = ReturnType<typeof createKhataService>;

export function createKhataService(repository: KhataRepository) {
  return {
    list(query: KhataListQuery): Promise<KhataPage> {
      return repository.list(query);
    },

    async get(farmerId: number): Promise<KhataRecord> {
      const balance = await repository.get(farmerId);
      if (!balance) throw new HttpError(404, 'Farmer not found');
      return balance;
    },
  };
}
