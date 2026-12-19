// Shared billing rules used by services that need to snapshot an applicable rate.

import type { RateFinder } from './billing.queries.ts';

export async function getRate(
  findRate: RateFinder,
  rentalServiceId: number,
  farmerGroupId: number | null,
): Promise<string | undefined> {
  return findRate(rentalServiceId, farmerGroupId);
}
