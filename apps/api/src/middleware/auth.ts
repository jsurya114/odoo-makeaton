// Reads the access JWT from an httpOnly cookie, loads the user from the database on every request and enforces roles.
// Two tokens: a short access token that every request carries, and a longer refresh token that is sent only to
// /api/auth/refresh to get a new pair. Each carries only the user id and their session version. Role and active state come from the database row, so
// a role change or a deactivation applies at once, and raising the version ends every session signed before it (engineering standards section 12). Login itself is added with issue #7's auth module.

import type { Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import type { Kysely } from 'kysely';
import type { UserRole } from '@dharti/shared';
import { USER_ROLES } from '@dharti/shared';
import type { Database } from '../lib/db.ts';
import { HttpError } from '../lib/http-error.ts';

export interface AuthUser {
  id: number;
  role: UserRole;
}

/** Finds a user whose session version is still the one in the token. Undefined when there is none. */
export type UserLoader = (
  id: number,
  sessionVersion: number,
) => Promise<{ id: number; role: string; isActive: boolean } | undefined>;

/** The session version of a new user, as in the database. */
const FIRST_SESSION = 1;

export const AUTH_COOKIE = 'dharti_session';
export const REFRESH_COOKIE = 'dharti_refresh';
/** Minutes and days a token lives. The access token is short because it cannot be taken back before it ends. */
export const ACCESS_MINUTES = 15;
export const REFRESH_DAYS = 7;

type TokenKind = 'access' | 'refresh';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
    /** Request parts that passed validate(), keyed by 'body', 'query' or 'params'. */
    validated?: Partial<Record<'body' | 'query' | 'params', unknown>>;
  }
}

export function createUserLoader(db: Kysely<Database>): UserLoader {
  return async (id, sessionVersion) => {
    const row = await db
      .selectFrom('app_user')
      .select(['id', 'role', 'is_active'])
      .where('id', '=', id)
      .where('session_version', '=', sessionVersion)
      .executeTakeFirst();
    return row ? { id: Number(row.id), role: String(row.role), isActive: Boolean(row.is_active) } : undefined;
  };
}

export interface TokenClaims {
  id: number;
  sessionVersion: number;
  /** Refresh tokens only: the sign-in session they belong to and the one-time id inside this token. */
  sessionId?: string;
  tokenId?: string;
}

/** Reads one of the two cookies. A token of the other kind is refused, so a refresh token cannot open the API. */
export function readToken(req: Request, secret: string, kind: TokenKind = 'access'): TokenClaims | null {
  const cookie = kind === 'access' ? AUTH_COOKIE : REFRESH_COOKIE;
  const token = (req.cookies as Record<string, string> | undefined)?.[cookie];
  if (!token) return null;
  const payload = jwt.verify(token, secret, { algorithms: ['HS256'] }) as {
    sub?: string;
    ver?: number;
    typ?: string;
    sid?: string;
    jti?: string;
  };
  if (payload.typ !== kind) return null;
  const id = Number(payload.sub);
  const sessionVersion = Number(payload.ver);
  if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(sessionVersion)) return null;
  if (kind === 'access') return { id, sessionVersion };
  return typeof payload.sid === 'string' && typeof payload.jti === 'string'
    ? { id, sessionVersion, sessionId: payload.sid, tokenId: payload.jti }
    : null;
}

/** Sent by the web app with the id of the account it is using. */
export const ACCOUNT_HEADER = 'x-account-id';

export function requireAuth(loadUser: UserLoader, secret: string): RequestHandler {
  return async (req, _res, next) => {
    let token: ReturnType<typeof readToken>;
    try {
      token = readToken(req, secret);
    } catch {
      return next(new HttpError(401, 'Your session has expired. Please sign in again'));
    }
    if (token === null) return next(new HttpError(401, 'Please sign in'));

    const user = await loadUser(token.id, token.sessionVersion);
    if (!user || !user.isActive || !(USER_ROLES as readonly string[]).includes(user.role)) {
      return next(new HttpError(401, 'Your session is no longer valid. Please sign in again'));
    }
    // The browser says whose session it believes it is using. If another tab signed in as someone else in between,
    // the cookies are theirs now: refuse, so a request from the old account is never saved as the new one.
    const claimed = req.header(ACCOUNT_HEADER);
    if (claimed !== undefined && claimed !== String(user.id))
      return next(
        new HttpError(
          409,
          'Another account signed in on this device. Reloading',
          undefined,
          'ACCOUNT_CHANGED',
        ),
      );
    req.user = { id: user.id, role: user.role as UserRole };
    next();
  };
}

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'Please sign in'));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, 'You are not allowed to do this'));
    next();
  };
}

export function signSession(userId: number, secret: string, sessionVersion = FIRST_SESSION): string {
  return jwt.sign({ ver: sessionVersion, typ: 'access' }, secret, {
    subject: String(userId),
    expiresIn: `${ACCESS_MINUTES}m`,
    algorithm: 'HS256',
  });
}

/** A refresh token names its session and carries a one-time id (`jti`) that the next refresh swaps. */
export function signRefresh(
  userId: number,
  secret: string,
  sessionVersion: number,
  sessionId: string,
  tokenId: string,
): string {
  return jwt.sign({ ver: sessionVersion, typ: 'refresh', sid: sessionId }, secret, {
    subject: String(userId),
    jwtid: tokenId,
    expiresIn: `${REFRESH_DAYS}d`,
    algorithm: 'HS256',
  });
}
