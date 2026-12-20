// POST /api/auth/login, POST /api/auth/logout, GET /api/auth/me. HTTP only: the rules live in auth.service.ts.

import { Router, type Response } from 'express';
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
  /** Limits tries per phone and address: stops one person guessing a PIN. */
  limiter: RateLimiter;
  /** Limits tries per phone from any address, with a higher cap: stops guessing spread over many addresses. */
  accountLimiter: RateLimiter;
  secureCookie: boolean;
}

const COOKIE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

/** Signs the user in on this browser. Used by sign-in and by a partner's sign-up. */
export function startSession(
  res: Response,
  userId: number,
  secret: string,
  secureCookie: boolean,
  sessionVersion?: number,
): void {
  res.cookie(AUTH_COOKIE, signSession(userId, secret, sessionVersion), {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookie,
    maxAge: COOKIE_MAX_AGE_MS,
  });
}

export function tooManyTries(res: Response, wait: number): never {
  res.setHeader('Retry-After', String(wait));
  throw new HttpError(
    429,
    `Too many wrong tries. Try again in ${Math.ceil(wait / 60)} minute(s)`,
    undefined,
    'TOO_MANY_TRIES',
  );
}

export function authRouter(options: AuthRouterOptions): Router {
  const { findUser, loadUser, secret, limiter, accountLimiter, secureCookie } = options;
  const router = Router();

  router.post('/auth/login', validate(loginSchema), async (req, res) => {
    const input = req.validated?.body as LoginInput;
    const addressKey = `${input.phone}|${req.ip ?? ''}`;
    const accountKey = input.phone;
    // Count the tries now, before any slow work, so a burst of requests cannot all pass the check.
    // An address that is already refused never touches the phone's count, so one noisy address
    // cannot use up the tries that belong to the real user on another address.
    const addressWait = limiter.attempt(addressKey);
    if (addressWait > 0) tooManyTries(res, addressWait);
    const accountWait = accountLimiter.attempt(accountKey);
    if (accountWait > 0) {
      limiter.release(addressKey);
      tooManyTries(res, accountWait);
    }
    const user = await authenticate(findUser, input);
    // A correct sign-in clears this address's tries and gives back the account's try.
    limiter.reset(addressKey);
    accountLimiter.release(accountKey);
    startSession(res, user.id, secret, secureCookie, user.sessionVersion);
    res.json({ id: user.id, fullName: user.fullName, role: user.role });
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
