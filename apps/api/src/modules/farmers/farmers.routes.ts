// /api/farmers: list and search, create, profile, and a farmer's fields. HTTP only: rules live in farmers.service.ts.

import { Router, type RequestHandler } from 'express';
import {
  farmerCreateSchema,
  farmerListQuerySchema,
  farmerUpdateSchema,
  fieldCreateSchema,
  idParamSchema,
  listQuerySchema,
  type FarmerCreateInput,
  type FarmerListQuery,
  type FarmerUpdateInput,
  type FieldCreateInput,
  type IdParam,
  type ListQuery,
} from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import type { FarmersService } from './farmers.service.ts';

/** Staff and the owner run the front desk; operators and partners do not need the farmer book. */
const frontDesk = requireRole('owner', 'staff');

export function farmersRouter(service: FarmersService, authenticate: RequestHandler): Router {
  const router = Router();
  // Village names are public reference data. A farmer picks theirs while signing up, before they have a login.
  router.get('/villages', noStore, validate(listQuerySchema, 'query'), async (req, res) => {
    res.json(await service.listVillages(req.validated?.query as ListQuery));
  });

  // Farmers hold phone numbers and money balances, so no response is kept by a browser or a proxy.
  router.use('/farmers', authenticate, frontDesk, noStore);

  router.get('/farmers', validate(farmerListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.list(req.validated?.query as FarmerListQuery));
  });

  router.post('/farmers', validate(farmerCreateSchema), async (req, res) => {
    res.status(201).json(await service.create(req.validated?.body as FarmerCreateInput));
  });

  router.patch(
    '/farmers/:id',
    validate(idParamSchema, 'params'),
    validate(farmerUpdateSchema),
    async (req, res) => {
      const { id } = req.validated?.params as IdParam;
      res.json(await service.update(id, req.validated?.body as FarmerUpdateInput, req.user!.id));
    },
  );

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
