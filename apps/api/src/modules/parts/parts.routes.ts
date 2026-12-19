// /api/spare-parts: stock with the reorder flag, and recording parts that arrive. HTTP only: rules are in parts.service.ts.

import { Router, type RequestHandler } from 'express';
import {
  idParamSchema,
  sparePartListQuerySchema,
  sparePartPurchaseSchema,
  type IdParam,
  type SparePartListQuery,
  type SparePartPurchaseInput,
} from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import type { PartsService } from './parts.service.ts';

export function partsRouter(service: PartsService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use('/spare-parts', authenticate, requireRole('owner', 'staff'), noStore);

  router.get('/spare-parts', validate(sparePartListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.list(req.validated?.query as SparePartListQuery));
  });

  router.post(
    '/spare-parts/:id/purchases',
    validate(idParamSchema, 'params'),
    validate(sparePartPurchaseSchema),
    async (req, res) => {
      const { id } = req.validated?.params as IdParam;
      // requireRole has already refused anyone who is not signed in, so a user is always here.
      const part = await service.recordPurchase(
        id,
        req.validated?.body as SparePartPurchaseInput,
        req.user!.id,
      );
      res.status(201).json(part);
    },
  );

  return router;
}
