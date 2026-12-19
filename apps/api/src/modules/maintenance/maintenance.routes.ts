// /api/machines/service-due: the engines due for service. HTTP only: the rules live in maintenance.service.ts.

import { Router, type RequestHandler } from 'express';
import { serviceDueQuerySchema, type ServiceDueQuery } from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import type { MaintenanceService } from './maintenance.service.ts';

export function maintenanceRouter(service: MaintenanceService, authenticate: RequestHandler): Router {
  const router = Router();

  // Service hours change as jobs finish, so this is live data and never cached.
  router.get(
    '/machines/service-due',
    authenticate,
    requireRole('owner', 'staff'),
    noStore,
    validate(serviceDueQuerySchema, 'query'),
    async (req, res) => {
      res.json(await service.listServiceDue(req.validated?.query as ServiceDueQuery));
    },
  );

  return router;
}
