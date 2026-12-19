// POST /api/auth/login, POST /api/auth/logout, GET /api/auth/me. HTTP only: the rules live in auth.service.ts.

import { Router } from 'express';
import { loginSchema, type LoginInput } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { RateLimiter } from '../../lib/rate-limit.ts';
import { AUTH_COOKIE, requireAuth, signSession, type UserLoader } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { UserFinder } from './auth.queries.ts';
import { authenticate } from './auth.service.ts';

export interface AuthRouterOptions {
  findUser: UserFinder;
  loadUser: UserLoader;
  secret: string;
  limiter: RateLimiter;
  secureCookie: boolean;
}

const COOKIE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function authRouter(options: AuthRouterOptions): Router {
  const { findUser, loadUser, secret, limiter, secureCookie } = options;
  const router = Router();

  router.post('/auth/login', validate(loginSchema), async (req, res) => {
    const input = req.validated?.body as LoginInput;
    const key = `${input.phone}|${req.ip ?? ''}`;
    const wait = limiter.check(key);
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      throw new HttpError(429, `Too many wrong tries. Try again in ${Math.ceil(wait / 60)} minute(s)`, undefined, 'TOO_MANY_TRIES');
    }
    try {
      const user = await authenticate(findUser, input);
      limiter.reset(key);
      res.cookie(AUTH_COOKIE, signSession(user.id, secret), {
        httpOnly: true,
        sameSite: 'lax',
        secure: secureCookie,
        maxAge: COOKIE_MAX_AGE_MS,
      });
      res.json({ id: user.id, fullName: user.fullName, role: user.role });
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) limiter.fail(key);
      throw error;
    }
  });

  router.post('/auth/logout', (_req, res) => {
    res.clearCookie(AUTH_COOKIE, { httpOnly: true, sameSite: 'lax', secure: secureCookie });
    res.status(204).end();
  });

  router.get('/auth/me', requireAuth(loadUser, secret), (req, res) => {
    res.json({ id: req.user!.id, role: req.user!.role });
  });

  return router;
}
