// /api/fuel: log a diesel fill, and list fills for staff. HTTP only: the rules live in fuel.service.ts.

import { Router, type RequestHandler } from 'express';
import { fuelFillSchema, fuelListQuerySchema, type FuelFillInput, type FuelListQuery } from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { FuelService } from './fuel.service.ts';

const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

export function fuelRouter(service: FuelService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use('/fuel', authenticate, noStore);

  router.post(
    '/fuel',
    requireRole('owner', 'staff', 'operator'),
    validate(fuelFillSchema),
    async (req, res) => {
      res.status(201).json(await service.record(req.user!, req.validated?.body as FuelFillInput));
    },
  );

  router.get(
    '/fuel',
    requireRole('owner', 'staff'),
    validate(fuelListQuerySchema, 'query'),
    async (req, res) => {
      res.json(await service.list(req.validated?.query as FuelListQuery));
    },
  );

  return router;
}
