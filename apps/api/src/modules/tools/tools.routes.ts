// HTTP routes for the tools desk: tools free to lend, checkout, return, settlement and overdue lists.

import {
  availableToolsQuerySchema,
  toolCheckoutCreateSchema,
  toolCheckoutIdParamsSchema,
  toolCheckoutListQuerySchema,
  toolCheckoutReturnSchema,
  toolIdParamsSchema,
  toolQuoteQuerySchema,
  type AvailableToolsQuery,
  type ToolCheckoutCreateInput,
  type ToolCheckoutListQuery,
  type ToolCheckoutReturnInput,
  type ToolQuoteQuery,
} from '@dharti/shared';
import { Router } from 'express';
import { requireAuth, requireRole, type UserLoader } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import { createToolCheckoutService } from './tools.service.ts';

export type ToolCheckoutService = ReturnType<typeof createToolCheckoutService>;

export function toolsRouter(service: ToolCheckoutService, loadUser: UserLoader, secret: string): Router {
  const router = Router();
  // Scoped to these paths: every router shares /api, so an unscoped guard would also block later modules.
  // Checkouts hold phone numbers, so nothing is kept by a browser or a proxy.
  router.use(
    ['/tools', '/tool-checkouts'],
    requireAuth(loadUser, secret),
    requireRole('owner', 'staff'),
    noStore,
  );

  router.get('/tools/available', validate(availableToolsQuerySchema, 'query'), async (req, res) => {
    res.json(await service.listAvailable(req.validated?.query as AvailableToolsQuery));
  });

  router.get(
    '/tools/:id/quote',
    validate(toolIdParamsSchema, 'params'),
    validate(toolQuoteQuerySchema, 'query'),
    async (req, res) => {
      const { id } = req.validated?.params as { id: number };
      res.json(await service.quote(id, req.validated?.query as ToolQuoteQuery));
    },
  );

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
