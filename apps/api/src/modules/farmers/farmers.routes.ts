// /api/farmers: list and search, create, profile, and a farmer's fields. HTTP only: rules live in farmers.service.ts.

import { Router, type RequestHandler } from 'express';
import {
  farmerCreateSchema,
  farmerListQuerySchema,
  fieldCreateSchema,
  idParamSchema,
  listQuerySchema,
  type FarmerCreateInput,
  type FarmerListQuery,
  type FieldCreateInput,
  type IdParam,
  type ListQuery,
} from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { FarmersService } from './farmers.service.ts';

// Farmers hold phone numbers and money balances, so no response is kept by a browser or a proxy (standards section 8).
const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

/** Staff and the owner run the front desk; operators and partners do not need the farmer book. */
const frontDesk = requireRole('owner', 'staff');

export function farmersRouter(service: FarmersService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(['/farmers', '/villages'], authenticate, frontDesk, noStore);

  router.get('/villages', validate(listQuerySchema, 'query'), async (req, res) => {
    res.json(await service.listVillages(req.validated?.query as ListQuery));
  });

  router.get('/farmers', validate(farmerListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.list(req.validated?.query as FarmerListQuery));
  });

  router.post('/farmers', validate(farmerCreateSchema), async (req, res) => {
    res.status(201).json(await service.create(req.validated?.body as FarmerCreateInput));
  });

  router.get('/farmers/:id', validate(idParamSchema, 'params'), async (req, res) => {
    const { id } = req.validated?.params as IdParam;
    res.json(await service.profile(id));
  });

  router.get(
    '/farmers/:id/fields',
    validate(idParamSchema, 'params'),
    validate(listQuerySchema, 'query'),
    async (req, res) => {
      const { id } = req.validated?.params as IdParam;
      res.json(await service.listFields(id, req.validated?.query as ListQuery));
    },
  );

  router.post(
    '/farmers/:id/fields',
    validate(idParamSchema, 'params'),
    validate(fieldCreateSchema),
    async (req, res) => {
      const { id } = req.validated?.params as IdParam;
      res.status(201).json(await service.addField(id, req.validated?.body as FieldCreateInput));
    },
  );

  return router;
}
