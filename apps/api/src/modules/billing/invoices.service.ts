// Invoice business rules stay between the route contract and the billing queries.

import type { InvoiceCreateInput, InvoiceListQuery } from '@dharti/shared';
import { announce, type Notifier } from '../../lib/announce.ts';
import { HttpError } from '../../lib/http-error.ts';
import type { InvoiceListItem, InvoiceRecord } from './invoices.queries.ts';
import type { PageResult } from '@dharti/shared';

export interface InvoiceRepository {
  create(input: InvoiceCreateInput, createdBy: number): Promise<InvoiceRecord>;
  get(id: number): Promise<InvoiceRecord | undefined>;
  list(query: InvoiceListQuery): Promise<PageResult<InvoiceListItem>>;
}

export type InvoiceService = ReturnType<typeof createInvoiceService>;

export function createInvoiceService(repository: InvoiceRepository, notify: Notifier) {
  return {
    async create(input: InvoiceCreateInput, createdBy: number): Promise<InvoiceRecord> {
      const invoice = await repository.create(input, createdBy);
      await announce(notify, {
        name: 'invoice.created',
        data: { invoiceId: invoice.id, farmerId: invoice.farmerId },
      });
      return invoice;
    },

    async get(id: number): Promise<InvoiceRecord> {
      const invoice = await repository.get(id);
      if (!invoice) throw new HttpError(404, 'Invoice not found');
      return invoice;
    },

    list(query: InvoiceListQuery) {
      return repository.list(query);
    },
  };
}
