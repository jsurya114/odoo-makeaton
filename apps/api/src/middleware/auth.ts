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
/** However often it is refreshed, a session ends this many days after the sign-in that began it. */
export const MAX_SESSION_DAYS = 30;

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

/** Reads one of the two cookies. A token of the other kind is refused, so a refresh token cannot open the API. */
export function readToken(
  req: Request,
  secret: string,
  kind: TokenKind = 'access',
): { id: number; sessionVersion: number; signedInAt: number } | null {
  const cookie = kind === 'access' ? AUTH_COOKIE : REFRESH_COOKIE;
  const token = (req.cookies as Record<string, string> | undefined)?.[cookie];
  if (!token) return null;
  const payload = jwt.verify(token, secret, { algorithms: ['HS256'] }) as {
    sub?: string;
    ver?: number;
    typ?: string;
    sia?: number;
    iat?: number;
  };
  if (payload.typ !== kind) return null;
  const id = Number(payload.sub);
  const sessionVersion = Number(payload.ver);
  // `sia` is when the sign-in began; a refresh passes it on, so a stolen token cannot be renewed for ever.
  const signedInAt = Number(payload.sia ?? payload.iat);
  return Number.isInteger(id) && id > 0 && Number.isInteger(sessionVersion) && Number.isFinite(signedInAt)
    ? { id, sessionVersion, signedInAt }
    : null;
}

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

function sign(
  kind: TokenKind,
  userId: number,
  secret: string,
  sessionVersion: number,
  signedInAt?: number,
): string {
  return jwt.sign({ ver: sessionVersion, typ: kind, ...(signedInAt ? { sia: signedInAt } : {}) }, secret, {
    subject: String(userId),
    expiresIn: kind === 'access' ? `${ACCESS_MINUTES}m` : `${REFRESH_DAYS}d`,
    algorithm: 'HS256',
  });
}

export function signSession(userId: number, secret: string, sessionVersion = FIRST_SESSION): string {
  return sign('access', userId, secret, sessionVersion);
}

export function signRefresh(
  userId: number,
  secret: string,
  sessionVersion = FIRST_SESSION,
  signedInAt?: number,
): string {
  return sign('refresh', userId, secret, sessionVersion, signedInAt);
}
