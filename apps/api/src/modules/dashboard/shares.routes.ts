// Share links. HTTP only: the rules live in shares.service.ts.
//   /api/dashboard/shares          the owner makes, lists and revokes links
//   /api/shared/:token[/machines|/dues]   anyone with a working link reads that report, without signing in

import { Router, type RequestHandler } from 'express';
import {
  shareCreateSchema,
  shareListQuerySchema,
  shareTokenParamSchema,
  villageDuesQuerySchema,
  type ShareCreateInput,
  type ShareListQuery,
  type VillageDuesQuery,
} from '@dharti/shared';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import { linkNotFound, type SharesService } from './shares.service.ts';

export function sharesRouter(service: SharesService, authenticate: RequestHandler): Router {
  const router = Router();
  // Anything that is not a well-formed token is a link that does not work: the same 404, never a 400.
  router.param('token', (_req, _res, next, value) =>
    next(shareTokenParamSchema.safeParse({ token: value }).success ? undefined : linkNotFound()),
  );
  const token = (req: { params: Record<string, string | string[] | undefined> }) => String(req.params.token);

  router.use('/dashboard/shares', authenticate, requireRole('owner'), noStore);

  router.get('/dashboard/shares', validate(shareListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.list(req.validated?.query as ShareListQuery));
  });

  router.post('/dashboard/shares', validate(shareCreateSchema), async (req, res) => {
    // requireRole has already refused anyone who is not signed in, so a user is always here.
    res.status(201).json(await service.create(req.validated?.body as ShareCreateInput, req.user!.id));
  });

  router.delete('/dashboard/shares/:token', async (req, res) => {
    await service.revoke(token(req), req.user!.id);
    res.status(204).end();
  });

  // The token is the secret: never cache the answer, and never send the address on as a Referer.
  router.use('/shared', noStore, (_req, res, next) => {
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  router.get('/shared/:token', async (req, res) => {
    res.json(await service.view(token(req)));
  });

  router.get('/shared/:token/machines', validate(villageDuesQuerySchema, 'query'), async (req, res) => {
    res.json(await service.machines(token(req), req.validated?.query as VillageDuesQuery));
  });

  router.get('/shared/:token/dues', validate(villageDuesQuerySchema, 'query'), async (req, res) => {
    res.json(await service.dues(token(req), req.validated?.query as VillageDuesQuery));
  });

  return router;
}
