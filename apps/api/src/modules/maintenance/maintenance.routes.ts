// /api/machines: the service due list and reporting a breakdown. HTTP only: the rules live in maintenance.service.ts.

import { Router, type RequestHandler } from 'express';
import {
  breakdownCreateSchema,
  idParamSchema,
  serviceDueQuerySchema,
  type BreakdownCreateInput,
  type IdParam,
  type ServiceDueQuery,
} from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import type { MaintenanceService } from './maintenance.service.ts';

export function maintenanceRouter(service: MaintenanceService, authenticate: RequestHandler): Router {
  const router = Router();
  // Service hours and breakdowns change the schedule, so they are live data and never cached.
  router.use('/machines', authenticate, requireRole('owner', 'staff'), noStore);

  router.get('/machines/service-due', validate(serviceDueQuerySchema, 'query'), async (req, res) => {
    res.json(await service.listServiceDue(req.validated?.query as ServiceDueQuery));
  });

  router.post(
    '/machines/:id/breakdowns',
    validate(idParamSchema, 'params'),
    validate(breakdownCreateSchema),
    async (req, res) => {
      const { id } = req.validated?.params as IdParam;
      // requireRole has already refused anyone who is not signed in, so a user is always here.
      const report = await service.reportBreakdown(
        id,
        req.validated?.body as BreakdownCreateInput,
        req.user!.id,
      );
      res.status(201).json(report);
    },
  );

  return router;
}
