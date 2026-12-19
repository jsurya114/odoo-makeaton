// Payment routes record and page receipts without changing invoice records.

import type { PaymentCreateInput, PaymentListQuery } from '@dharti/shared';
import { paymentCreateSchema, paymentListQuerySchema } from '@dharti/shared';
import { Router } from 'express';
import type { UserLoader } from '../../middleware/auth.ts';
import { requireAuth, requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import type { PaymentService } from './payments.service.ts';

export interface PaymentsRouterOptions {
  service: PaymentService;
  loadUser: UserLoader;
  secret: string;
}

export function paymentsRouter({ service, loadUser, secret }: PaymentsRouterOptions): Router {
  const router = Router();
  const authenticated = requireAuth(loadUser, secret);
  const staffOnly = requireRole('owner', 'staff');

  router.use('/payments', noStore);

  router.get(
    '/payments',
    authenticated,
    staffOnly,
    validate(paymentListQuerySchema, 'query'),
    async (req, res) => {
      res.json(await service.list(req.validated?.query as PaymentListQuery));
    },
  );

  router.post('/payments', authenticated, staffOnly, validate(paymentCreateSchema), async (req, res) => {
    const payment = await service.record(req.validated?.body as PaymentCreateInput, req.user!.id);
    res.status(201).json(payment);
  });

  return router;
}
