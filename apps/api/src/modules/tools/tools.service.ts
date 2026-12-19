// Tool checkout workflow and business rules. Routes and database access call this service.

import type {
  ToolCondition,
  ToolCheckoutCreateInput,
  ToolCheckoutListQuery,
  ToolCheckoutReturnInput,
} from '@dharti/shared';
import type { LiveEvent } from '../../lib/sse.ts';
import { HttpError } from '../../lib/http-error.ts';
import { getRate } from '../billing/billing.service.ts';
import type { RateFinder } from '../billing/billing.queries.ts';
import type { ToolCheckoutRecord, ToolCheckoutTerms } from './tool-checkouts.queries.ts';

export interface ToolCheckoutRepository {
  findCheckoutTerms(toolId: number, farmerId: number): Promise<ToolCheckoutTerms | undefined>;
  bookingBelongsToFarmer(bookingId: number, farmerId: number): Promise<boolean>;
  createCheckout(
    input: ToolCheckoutCreateInput,
    checkedOutBy: number,
    dailyRate: string,
    depositAmount: string,
  ): Promise<number>;
  listCheckouts(query: ToolCheckoutListQuery): Promise<{
    items: ToolCheckoutRecord[];
    total: number;
    page: number;
    pageSize: number;
    pages: number;
  }>;
  findSettlement(id: number): Promise<ToolCheckoutRecord | undefined>;
  returnCheckout(id: number, input: ToolCheckoutReturnInput, checkedInBy: number): Promise<void>;
}

// PS-16: a tool that came back broken, or never came back, cannot go to another farmer.
const UNUSABLE_CONDITIONS: readonly ToolCondition[] = ['damaged', 'lost'];

export type ToolCheckoutNotifier = (event: LiveEvent) => Promise<void>;

export function createToolCheckoutService(
  repository: ToolCheckoutRepository,
  findRate: RateFinder,
  notify: ToolCheckoutNotifier,
  now: () => Date = () => new Date(),
) {
  async function settlement(id: number): Promise<ToolCheckoutRecord> {
    const checkout = await repository.findSettlement(id);
    if (!checkout) throw new HttpError(404, 'Tool checkout not found');
    return checkout;
  }

  return {
    async create(input: ToolCheckoutCreateInput, checkedOutBy: number): Promise<ToolCheckoutRecord> {
      if (Date.parse(input.dueBackAt) <= now().getTime()) {
        throw new HttpError(
          400,
          'Choose a return time in the future',
          { dueBackAt: 'Choose a future time' },
          'VALIDATION',
        );
      }

      const terms = await repository.findCheckoutTerms(input.toolId, input.farmerId);
      if (!terms) throw new HttpError(404, 'Tool or farmer not found');
      if (
        input.bookingId !== undefined &&
        !(await repository.bookingBelongsToFarmer(input.bookingId, input.farmerId))
      ) {
        throw new HttpError(404, 'Booking not found for this farmer');
      }
      if (!terms.isActive || !terms.isTakeHome) {
        throw new HttpError(409, 'This tool is not available for checkout', undefined, 'TOOL_UNAVAILABLE');
      }

      if (UNUSABLE_CONDITIONS.includes(terms.condition)) {
        throw new HttpError(
          409,
          `This tool is ${terms.condition} and cannot be checked out`,
          undefined,
          'TOOL_UNAVAILABLE',
        );
      }

      const dailyRate = await getRate(findRate, terms.rentalServiceId, terms.farmerGroupId);
      if (!dailyRate) {
        throw new HttpError(409, 'No current rate is configured for this tool', undefined, 'RATE_NOT_FOUND');
      }

      const id = await repository.createCheckout(input, checkedOutBy, dailyRate, terms.depositAmount);
      const checkout = await repository.findSettlement(id);
      if (!checkout) throw new HttpError(500, 'The checkout could not be loaded');
      await notify({ name: 'tools.changed', data: { toolCheckoutId: id, toolId: input.toolId } });
      return checkout;
    },

    async list(query: ToolCheckoutListQuery) {
      return repository.listCheckouts(query);
    },

    settlement,

    async returnTool(
      id: number,
      input: ToolCheckoutReturnInput,
      checkedInBy: number,
    ): Promise<ToolCheckoutRecord> {
      await repository.returnCheckout(id, input, checkedInBy);
      const checkout = await settlement(id);
      await notify({ name: 'tools.changed', data: { toolCheckoutId: id, toolId: checkout.toolId } });
      return checkout;
    },
  };
}
