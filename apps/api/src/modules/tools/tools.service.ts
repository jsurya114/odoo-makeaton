// Tool checkout workflow and business rules. Routes and database access call this service.

import type {
  AvailableTool,
  AvailableToolsQuery,
  PageResult,
  ToolCheckoutCreateInput,
  ToolCheckoutListQuery,
  ToolCheckoutReturnInput,
  ToolQuote,
  ToolQuoteQuery,
} from '@dharti/shared';
import { announce, type Notifier } from '../../lib/announce.ts';
import { HttpError } from '../../lib/http-error.ts';
import { getRate } from '../billing/billing.service.ts';
import type { RateFinder } from '../billing/billing.queries.ts';
import type { ToolCheckoutRecord, ToolCheckoutTerms, ToolReturnBill } from './tool-checkouts.queries.ts';
import { assertToolUsable } from './tools.rules.ts';

export interface ToolCheckoutRepository {
  listAvailable(query: AvailableToolsQuery): Promise<PageResult<AvailableTool>>;
  findCheckoutTerms(toolId: number, farmerId: number): Promise<ToolCheckoutTerms | undefined>;
  quote(dueBackAt: string, dailyRate: string, depositAmount: string): Promise<ToolQuote>;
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
  returnCheckout(id: number, input: ToolCheckoutReturnInput, checkedInBy: number): Promise<ToolReturnBill>;
}

export function createToolCheckoutService(
  repository: ToolCheckoutRepository,
  findRate: RateFinder,
  notify: Notifier,
  now: () => Date = () => new Date(),
) {
  async function settlement(id: number): Promise<ToolCheckoutRecord> {
    const checkout = await repository.findSettlement(id);
    if (!checkout) throw new HttpError(404, 'Tool checkout not found');
    return checkout;
  }

  /** The rate and deposit for lending this tool to this farmer until then, or why it cannot go. */
  async function lendTerms(toolId: number, farmerId: number, dueBackAt: string) {
    if (Date.parse(dueBackAt) <= now().getTime()) {
      throw new HttpError(
        400,
        'Choose a return time in the future',
        { dueBackAt: 'Choose a future time' },
        'VALIDATION',
      );
    }

    const terms = await repository.findCheckoutTerms(toolId, farmerId);
    if (!terms) throw new HttpError(404, 'Tool or farmer not found');
    if (!terms.isActive || !terms.isTakeHome) {
      throw new HttpError(409, 'This tool is not available for checkout', undefined, 'TOOL_UNAVAILABLE');
    }

    assertToolUsable(terms.condition);

    const dailyRate = await getRate(findRate, terms.rentalServiceId, terms.farmerGroupId);
    if (!dailyRate) {
      throw new HttpError(409, 'No current rate is configured for this tool', undefined, 'RATE_NOT_FOUND');
    }
    return { terms, dailyRate };
  }

  return {
    /** What lending costs: the hire, billed on return, and the deposit taken now. */
    async quote(toolId: number, query: ToolQuoteQuery): Promise<ToolQuote> {
      const { terms, dailyRate } = await lendTerms(toolId, query.farmerId, query.dueBackAt);
      return repository.quote(query.dueBackAt, dailyRate, terms.depositAmount);
    },

    async create(input: ToolCheckoutCreateInput, checkedOutBy: number): Promise<ToolCheckoutRecord> {
      const { terms, dailyRate } = await lendTerms(input.toolId, input.farmerId, input.dueBackAt);
      if (
        input.bookingId !== undefined &&
        !(await repository.bookingBelongsToFarmer(input.bookingId, input.farmerId))
      ) {
        throw new HttpError(404, 'Booking not found for this farmer');
      }

      const id = await repository.createCheckout(input, checkedOutBy, dailyRate, terms.depositAmount);
      const checkout = await repository.findSettlement(id);
      if (!checkout) throw new HttpError(500, 'The checkout could not be loaded');
      await announce(notify, {
        name: 'tools.changed',
        data: { toolCheckoutId: id, toolId: input.toolId },
      });
      return checkout;
    },

    listAvailable(query: AvailableToolsQuery) {
      return repository.listAvailable(query);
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
      const bill = await repository.returnCheckout(id, input, checkedInBy);
      const checkout = await settlement(id);
      await announce(notify, {
        name: 'tools.changed',
        data: { toolCheckoutId: id, toolId: checkout.toolId },
      });
      await announce(notify, {
        name: 'invoice.created',
        data: { invoiceId: bill.invoiceId, farmerId: bill.farmerId },
      });
      return checkout;
    },
  };
}
