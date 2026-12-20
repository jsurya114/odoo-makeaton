// Reminder routes for owner and staff: 201 when a message was queued, 200 when today's was already there.
// HTTP only: the rules live in reminders.service.ts.

import { Router, type RequestHandler } from 'express';
import { farmerIdParamsSchema, idParamSchema, type IdParam } from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { RemindersService } from './reminders.service.ts';

export function remindersRouter(service: RemindersService, authenticate: RequestHandler): Router {
  const router = Router();
  const staffOnly = requireRole('owner', 'staff');

  router.post(
    '/khata/:farmerId/reminder',
    authenticate,
    staffOnly,
    validate(farmerIdParamsSchema, 'params'),
    async (req, res) => {
      const { farmerId } = req.validated?.params as { farmerId: number };
      const result = await service.remindDues(farmerId);
      res.status(result.created ? 201 : 200).json(result);
    },
  );

  router.post(
    '/tool-checkouts/:id/reminder',
    authenticate,
    staffOnly,
    validate(idParamSchema, 'params'),
    async (req, res) => {
      const result = await service.remindTool((req.validated?.params as IdParam).id);
      res.status(result.created ? 201 : 200).json(result);
    },
  );

  return router;
}
