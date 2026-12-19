// /api/machines and /api/machine-types: the fleet, adding a machine and recording a service. Owner and staff only.
// HTTP only: the rules live in machines.service.ts.

import { Router, type RequestHandler } from 'express';
import {
  idParamSchema,
  machineCreateSchema,
  machineListQuerySchema,
  machineServiceSchema,
  machineUpdateSchema,
  type IdParam,
  type MachineCreateInput,
  type MachineListQuery,
  type MachineServiceInput,
  type MachineUpdateInput,
} from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import type { MachinesService } from './machines.service.ts';

export function machinesRouter(service: MachinesService, authenticate: RequestHandler): Router {
  const router = Router();
  const office = requireRole('owner', 'staff');
  // Meters and service hours change as jobs finish, so this is live data and never cached.
  router.use(['/machines', '/machine-types'], authenticate, office, noStore);

  router.get('/machine-types', async (_req, res) => {
    res.json(await service.listTypes());
  });

  router.get('/machines', validate(machineListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.list(req.validated?.query as MachineListQuery));
  });

  router.post('/machines', validate(machineCreateSchema), async (req, res) => {
    res.status(201).json(await service.create(req.validated?.body as MachineCreateInput));
  });

  router.get('/machines/:id', validate(idParamSchema, 'params'), async (req, res) => {
    res.json(await service.get((req.validated?.params as IdParam).id));
  });

  router.patch(
    '/machines/:id',
    validate(idParamSchema, 'params'),
    validate(machineUpdateSchema),
    async (req, res) => {
      res.json(
        await service.update(
          (req.validated?.params as IdParam).id,
          req.validated?.body as MachineUpdateInput,
        ),
      );
    },
  );

  router.post(
    '/machines/:id/service',
    validate(idParamSchema, 'params'),
    validate(machineServiceSchema),
    async (req, res) => {
      // requireRole has already refused anyone who is not signed in, so a user is always here.
      res
        .status(201)
        .json(
          await service.recordService(
            (req.validated?.params as IdParam).id,
            req.validated?.body as MachineServiceInput,
            req.user!.id,
          ),
        );
    },
  );

  return router;
}
