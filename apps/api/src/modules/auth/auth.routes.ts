// POST /api/auth/login, POST /api/auth/refresh, POST /api/auth/logout, GET /api/auth/me. HTTP only: the rules live in auth.service.ts.

import { Router, type Response } from 'express';
import { loginSchema, type LoginInput } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { RateLimiter } from '../../lib/rate-limit.ts';
import {
  ACCESS_MINUTES,
  AUTH_COOKIE,
  REFRESH_COOKIE,
  MAX_SESSION_DAYS,
  REFRESH_DAYS,
  readToken,
  requireAuth,
  signRefresh,
  signSession,
  type UserLoader,
} from '../../middleware/auth.ts';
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

const ACCESS_MAX_AGE_MS = ACCESS_MINUTES * 60 * 1000;
const REFRESH_MAX_AGE_MS = REFRESH_DAYS * 24 * 60 * 60 * 1000;
/** The refresh cookie travels only to the auth routes, so ordinary requests never carry it. */
const REFRESH_PATH = '/api/auth';

/** Gives this browser a new access token and refresh token. Used by sign-in, refresh and a partner's sign-up. */
export function startSession(
  res: Response,
  userId: number,
  secret: string,
  secureCookie: boolean,
  sessionVersion?: number,
  /** When the sign-in began, in seconds. Given by a refresh, so the new refresh token keeps the original time. */
  signedInAt?: number,
): void {
  const cookie = { httpOnly: true, sameSite: 'lax', secure: secureCookie } as const;
  res.cookie(AUTH_COOKIE, signSession(userId, secret, sessionVersion), {
    ...cookie,
    maxAge: ACCESS_MAX_AGE_MS,
  });
  res.cookie(REFRESH_COOKIE, signRefresh(userId, secret, sessionVersion, signedInAt), {
    ...cookie,
    path: REFRESH_PATH,
    maxAge: REFRESH_MAX_AGE_MS,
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

  // The browser calls this when the access token has ended. A new pair is issued each time, so someone who keeps
  // working never has to sign in again, while a person who stops for REFRESH_DAYS must. The user is read from the
  // database, so a deactivated user or one whose sessions were ended is refused here.
  router.post('/auth/refresh', async (req, res) => {
    let token: ReturnType<typeof readToken> = null;
    try {
      token = readToken(req, secret, 'refresh');
    } catch {
      // An expired or altered token is the same as none.
    }
    const user = token ? await loadUser(token.id, token.sessionVersion) : undefined;
    const tooOld = token && Date.now() / 1000 - token.signedInAt > MAX_SESSION_DAYS * 24 * 60 * 60;
    if (!token || tooOld || !user || !user.isActive) throw new HttpError(401, 'Please sign in again');
    startSession(res, user.id, secret, secureCookie, token.sessionVersion, token.signedInAt);
    res.status(204).end();
  });

  router.post('/auth/logout', (_req, res) => {
    const cookie = { httpOnly: true, sameSite: 'lax', secure: secureCookie } as const;
    res.clearCookie(AUTH_COOKIE, cookie);
    res.clearCookie(REFRESH_COOKIE, { ...cookie, path: REFRESH_PATH });
    res.status(204).end();
  });

  router.get('/auth/me', requireAuth(loadUser, secret), (req, res) => {
    res.json({ id: req.user!.id, role: req.user!.role });
  });

  return router;
}
