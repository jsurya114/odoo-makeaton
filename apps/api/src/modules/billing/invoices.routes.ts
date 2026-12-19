// Invoice routes validate HTTP input and delegate bill rules to the billing service.

import type { InvoiceCreateInput, InvoiceListQuery } from '@dharti/shared';
import { invoiceCreateSchema, invoiceIdParamsSchema, invoiceListQuerySchema } from '@dharti/shared';
import { Router } from 'express';
import type { UserLoader } from '../../middleware/auth.ts';
import { requireAuth, requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import { renderInvoice } from './invoices.print.ts';
import type { InvoiceService } from './invoices.service.ts';

export interface BillingRouterOptions {
  service: InvoiceService;
  loadUser: UserLoader;
  secret: string;
}

export function billingRouter({ service, loadUser, secret }: BillingRouterOptions): Router {
  const router = Router();
  const authenticated = requireAuth(loadUser, secret);
  const staffOnly = requireRole('owner', 'staff');

  router.use('/invoices', noStore);

  router.get(
    '/invoices',
    authenticated,
    staffOnly,
    validate(invoiceListQuerySchema, 'query'),
    async (req, res) => {
      res.json(await service.list(req.validated?.query as InvoiceListQuery));
    },
  );

  router.post('/invoices', authenticated, staffOnly, validate(invoiceCreateSchema), async (req, res) => {
    const invoice = await service.create(req.validated?.body as InvoiceCreateInput, req.user!.id);
    res.status(201).json(invoice);
  });

  router.get(
    '/invoices/:id/print',
    authenticated,
    staffOnly,
    validate(invoiceIdParamsSchema, 'params'),
    async (req, res) => {
      const { id } = req.validated?.params as { id: number };
      res.type('html').send(renderInvoice(await service.get(id)));
    },
  );

  router.get(
    '/invoices/:id',
    authenticated,
    staffOnly,
    validate(invoiceIdParamsSchema, 'params'),
    async (req, res) => {
      const { id } = req.validated?.params as { id: number };
      res.json(await service.get(id));
    },
  );

  return router;
}
