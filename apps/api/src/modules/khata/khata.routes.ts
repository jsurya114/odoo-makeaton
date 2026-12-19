// Khata routes expose current balances, filtered and paginated from farmer_balance.

import type { KhataListQuery } from '@dharti/shared';
import { farmerIdParamsSchema, khataListQuerySchema } from '@dharti/shared';
import { Router } from 'express';
import type { UserLoader } from '../../middleware/auth.ts';
import { requireAuth, requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import type { KhataService } from './khata.service.ts';

export interface KhataRouterOptions {
  service: KhataService;
  loadUser: UserLoader;
  secret: string;
}

export function khataRouter({ service, loadUser, secret }: KhataRouterOptions): Router {
  const router = Router();
  const authenticated = requireAuth(loadUser, secret);
  const staffOnly = requireRole('owner', 'staff');

  router.use('/khata', noStore);

  router.get(
    '/khata',
    authenticated,
    staffOnly,
    validate(khataListQuerySchema, 'query'),
    async (req, res) => {
      res.json(await service.list(req.validated?.query as KhataListQuery));
    },
  );

  router.get(
    '/khata/:farmerId',
    authenticated,
    staffOnly,
    validate(farmerIdParamsSchema, 'params'),
    async (req, res) => {
      const { farmerId } = req.validated?.params as { farmerId: number };
      res.json(await service.get(farmerId));
    },
  );

  return router;
}
