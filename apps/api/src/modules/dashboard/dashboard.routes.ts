// /api/dashboard: the owner's numbers. HTTP only: the rules live in dashboard.service.ts.

import { Router, type RequestHandler } from 'express';
import {
  dashboardMachinesQuerySchema,
  dashboardPeriodSchema,
  villageDuesQuerySchema,
  type DashboardMachinesQuery,
  type DashboardPeriodQuery,
  type VillageDuesQuery,
} from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import type { DashboardService } from './dashboard.service.ts';

export function dashboardRouter(service: DashboardService, authenticate: RequestHandler): Router {
  const router = Router();
  // Profit and dues are the owner's to see. They are money, so no browser or proxy keeps them.
  router.use('/dashboard', authenticate, requireRole('owner'), noStore);

  router.get('/dashboard', validate(dashboardPeriodSchema, 'query'), async (req, res) => {
    res.json(await service.summary(req.validated?.query as DashboardPeriodQuery));
  });

  router.get('/dashboard/machines', validate(dashboardMachinesQuerySchema, 'query'), async (req, res) => {
    res.json(await service.machines(req.validated?.query as DashboardMachinesQuery));
  });

  router.get('/dashboard/dues', validate(villageDuesQuerySchema, 'query'), async (req, res) => {
    res.json(await service.villageDues(req.validated?.query as VillageDuesQuery));
  });

  return router;
}
