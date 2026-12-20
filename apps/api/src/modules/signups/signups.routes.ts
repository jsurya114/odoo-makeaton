// Sign-up routes. HTTP only: the rules live in signups.service.ts.
//   POST /api/auth/request-access            anyone: a staff or operator asks for an account (name and phone only, no session)
//   /api/signup-requests                     owner only: list, approve and reject

import { Router, type RequestHandler } from 'express';
import {
  idParamSchema,
  signupApproveSchema,
  signupListQuerySchema,
  signupRejectSchema,
  signupRequestSchema,
  type IdParam,
  type SignupApproveInput,
  type SignupListQuery,
  type SignupRejectInput,
  type SignupRequestInput,
} from '@dharti/shared';
import type { RateLimiter } from '../../lib/rate-limit.ts';
import { requireRole } from '../../middleware/auth.ts';
import { noStore } from '../../middleware/no-store.ts';
import { validate } from '../../middleware/validate.ts';
import { tooManyTries } from '../auth/auth.routes.ts';
import type { SignupsService } from './signups.service.ts';

export interface SignupsRouterOptions {
  service: SignupsService;
  authenticate: RequestHandler;
  /** Limits requests per address, so one address cannot fill the owner's list. */
  signupLimiter: RateLimiter;
}

export function signupsRouter({ service, authenticate, signupLimiter }: SignupsRouterOptions): Router {
  const router = Router();
  const me = (req: { user?: { id: number } }) => req.user!.id;

  router.post('/auth/request-access', validate(signupRequestSchema), async (req, res) => {
    const wait = signupLimiter.attempt(req.ip ?? '');
    if (wait > 0) tooManyTries(res, wait);
    await service.request(req.validated?.body as SignupRequestInput);
    // The same answer whether or not the phone already has an account.
    res.status(202).json({ status: 'pending' });
  });

  router.use('/signup-requests', authenticate, requireRole('owner'), noStore);

  router.get('/signup-requests', validate(signupListQuerySchema, 'query'), async (req, res) => {
    res.json(await service.list(req.validated?.query as SignupListQuery));
  });

  router.post(
    '/signup-requests/:id/approve',
    validate(idParamSchema, 'params'),
    validate(signupApproveSchema),
    async (req, res) => {
      res.json(
        await service.approve(
          (req.validated?.params as IdParam).id,
          me(req),
          req.validated?.body as SignupApproveInput,
        ),
      );
    },
  );

  router.post(
    '/signup-requests/:id/reject',
    validate(idParamSchema, 'params'),
    validate(signupRejectSchema),
    async (req, res) => {
      res.json(
        await service.reject(
          (req.validated?.params as IdParam).id,
          me(req),
          req.validated?.body as SignupRejectInput,
        ),
      );
    },
  );

  return router;
}
