// HTTP routes for checkout, return, settlement and overdue lists.

import {
  toolCheckoutCreateSchema,
  toolCheckoutIdParamsSchema,
  toolCheckoutListQuerySchema,
  toolCheckoutReturnSchema,
  type ToolCheckoutCreateInput,
  type ToolCheckoutListQuery,
  type ToolCheckoutReturnInput,
} from '@dharti/shared';
import { Router } from 'express';
import { requireAuth, requireRole, type UserLoader } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import { createToolCheckoutService } from './tools.service.ts';

export type ToolCheckoutService = ReturnType<typeof createToolCheckoutService>;

export function toolsRouter(service: ToolCheckoutService, loadUser: UserLoader, secret: string): Router {
  const router = Router();
  // Scoped to this path: every router shares /api, so an unscoped guard would also block later modules.
  router.use('/tool-checkouts', requireAuth(loadUser, secret), requireRole('owner', 'staff'));

  router.get('/tool-checkouts', validate(toolCheckoutListQuerySchema, 'query'), async (req, res) => {
    const query = req.validated?.query as ToolCheckoutListQuery;
    res.json(await service.list(query));
  });

  router.post('/tool-checkouts', validate(toolCheckoutCreateSchema), async (req, res) => {
    const input = req.validated?.body as ToolCheckoutCreateInput;
    const checkout = await service.create(input, req.user!.id);
    res.status(201).json(checkout);
  });

  router.get(
    '/tool-checkouts/:id/settlement',
    validate(toolCheckoutIdParamsSchema, 'params'),
    async (req, res) => {
      const { id } = req.validated?.params as { id: number };
      res.json(await service.settlement(id));
    },
  );

  router.post(
    '/tool-checkouts/:id/return',
    validate(toolCheckoutIdParamsSchema, 'params'),
    validate(toolCheckoutReturnSchema),
    async (req, res) => {
      const { id } = req.validated?.params as { id: number };
      const input = req.validated?.body as ToolCheckoutReturnInput;
      res.json(await service.returnTool(id, input, req.user!.id));
    },
  );

  return router;
}
