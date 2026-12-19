// /api/villages/lookup and POST /api/villages: find a village on OpenStreetMap and save it for the farmer
// form. HTTP only: rules live in villages.service.ts.

import { Router, type RequestHandler } from 'express';
import {
  villageCreateSchema,
  villageLookupQuerySchema,
  type VillageCreateInput,
  type VillageLookupQuery,
} from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import type { VillagesService } from './villages.service.ts';

export function villagesRouter(service: VillagesService, authenticate: RequestHandler): Router {
  const router = Router();
  // The same people who add farmers; the browser never calls the map service itself.
  const frontDesk = [authenticate, requireRole('owner', 'staff'), noStore];

  router.get(
    '/villages/lookup',
    ...frontDesk,
    validate(villageLookupQuerySchema, 'query'),
    async (req, res) => {
      const { q } = req.validated?.query as VillageLookupQuery;
      res.json(await service.lookup(q));
    },
  );

  router.post('/villages', ...frontDesk, validate(villageCreateSchema), async (req, res) => {
    const { village, created } = await service.add(req.validated?.body as VillageCreateInput);
    res.status(created ? 201 : 200).json(village);
  });

  return router;
}
