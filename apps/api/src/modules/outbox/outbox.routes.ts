// /api/outbox: the queued messages for staff to pass on, and marking each one sent or failed.
// HTTP only: the rules live in outbox.service.ts.

import { Router, type RequestHandler } from 'express';
import { idParamSchema, outboxListQuerySchema, type IdParam, type OutboxListQuery } from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { OutboxService } from './outbox.service.ts';

// Messages hold phone numbers and balances, so nothing is kept by a browser or a proxy (standards section 8).
const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

export function outboxRouter(service: OutboxService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use('/outbox', authenticate, requireRole('owner', 'staff'), noStore);

  router.get('/outbox', validate(outboxListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.list(req.validated?.query as OutboxListQuery));
  });

  router.post('/outbox/:id/sent', validate(idParamSchema, 'params'), async (req, res) => {
    await service.markSent((req.validated?.params as IdParam).id);
    res.status(204).end();
  });

  router.post('/outbox/:id/failed', validate(idParamSchema, 'params'), async (req, res) => {
    await service.markFailed((req.validated?.params as IdParam).id);
    res.status(204).end();
  });

  return router;
}
