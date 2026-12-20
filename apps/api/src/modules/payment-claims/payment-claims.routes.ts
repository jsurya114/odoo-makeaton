// Payment claim routes. HTTP only: the rules live in payment-claims.service.ts.
//   /api/my/invoices/:id, /api/my/payments   the signed-in farmer's own bill, dues and reported payments
//   /api/payment-claims                      owner and staff: accept or reject what farmers reported

import { Router, type RequestHandler } from 'express';
import {
  idParamSchema,
  paymentClaimCreateSchema,
  paymentClaimListQuerySchema,
  paymentClaimRejectSchema,
  type IdParam,
  type PaymentClaimCreateInput,
  type PaymentClaimListQuery,
  type PaymentClaimRejectInput,
} from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import type { PaymentClaimsService } from './payment-claims.service.ts';

export function paymentClaimsRouter(service: PaymentClaimsService, authenticate: RequestHandler): Router {
  const router = Router();
  const farmer = [authenticate, requireRole('farmer'), noStore];
  const office = [authenticate, requireRole('owner', 'staff'), noStore];

  router.get('/my/invoices/:id', ...farmer, validate(idParamSchema, 'params'), async (req, res) => {
    res.json(await service.bill(req.user!.id, (req.validated?.params as IdParam).id));
  });

  router.get('/my/payments/due', ...farmer, async (req, res) => {
    res.json(await service.due(req.user!.id));
  });

  router.get('/my/payments', ...farmer, validate(paymentClaimListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.listMine(req.user!.id, req.validated?.query as PaymentClaimListQuery));
  });

  router.post('/my/payments', ...farmer, validate(paymentClaimCreateSchema), async (req, res) => {
    const claim = await service.submit(req.user!.id, req.validated?.body as PaymentClaimCreateInput);
    res.status(201).json(claim);
  });

  router.get(
    '/payment-claims',
    ...office,
    validate(paymentClaimListQuerySchema, 'query'),
    async (req, res) => {
      res.json(await service.list(req.validated?.query as PaymentClaimListQuery));
    },
  );

  router.post(
    '/payment-claims/:id/accept',
    ...office,
    validate(idParamSchema, 'params'),
    async (req, res) => {
      res.json(await service.accept((req.validated?.params as IdParam).id, req.user!.id));
    },
  );

  router.post(
    '/payment-claims/:id/reject',
    ...office,
    validate(idParamSchema, 'params'),
    validate(paymentClaimRejectSchema),
    async (req, res) => {
      const { id } = req.validated?.params as IdParam;
      const { reason } = req.validated?.body as PaymentClaimRejectInput;
      res.json(await service.reject(id, reason, req.user!.id));
    },
  );

  return router;
}
