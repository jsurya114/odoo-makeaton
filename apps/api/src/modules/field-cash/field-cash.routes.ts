// /api/field-cash: an operator records cash taken on site; the office lists it and marks it handed over.
// HTTP only: the rules live in field-cash.service.ts.

import { Router, type RequestHandler } from 'express';
import {
  fieldCashListQuerySchema,
  fieldCashSchema,
  idParamSchema,
  type FieldCashInput,
  type FieldCashListQuery,
  type IdParam,
} from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { FieldCashService } from './field-cash.service.ts';

// Cash records name farmers and hold amounts, so nothing is kept by a browser or a proxy (standards section 8).
const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

export function fieldCashRouter(service: FieldCashService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use('/field-cash', authenticate, noStore);

  router.post('/field-cash', requireRole('operator'), validate(fieldCashSchema), async (req, res) => {
    res.status(201).json(await service.record(req.user!, req.validated?.body as FieldCashInput));
  });

  router.get(
    '/field-cash',
    requireRole('owner', 'staff'),
    validate(fieldCashListQuerySchema, 'query'),
    async (req, res) => {
      res.json(await service.listOpen(req.validated?.query as FieldCashListQuery));
    },
  );

  router.post(
    '/field-cash/:id/handover',
    requireRole('owner', 'staff'),
    validate(idParamSchema, 'params'),
    async (req, res) => {
      // The person who received the cash is the signed-in user, never someone named in the request.
      await service.handOver((req.validated?.params as IdParam).id, req.user!.id);
      res.status(204).end();
    },
  );

  return router;
}
