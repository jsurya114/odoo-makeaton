// Reads the JWT from an httpOnly cookie, loads the user from the database on every request and enforces roles.
// The token carries only the user id. Role and active state come from the database row, so a role change or a
// deactivation applies at once (engineering standards section 12). Login itself is added with issue #7's auth module.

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

/** Finds a user by id. Returns undefined when there is no such user. */
export type UserLoader = (id: number) => Promise<{ id: number; role: string; isActive: boolean } | undefined>;

export const AUTH_COOKIE = 'dharti_session';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
    /** Request parts that passed validate(), keyed by 'body', 'query' or 'params'. */
    validated?: Partial<Record<'body' | 'query' | 'params', unknown>>;
  }
}

export function createUserLoader(db: Kysely<Database>): UserLoader {
  return async (id) => {
    const row = await db
      .selectFrom('app_user')
      .select(['id', 'role', 'is_active'])
      .where('id', '=', id)
      .executeTakeFirst();
    return row ? { id: Number(row.id), role: String(row.role), isActive: Boolean(row.is_active) } : undefined;
  };
}

function tokenUserId(req: Request, secret: string): number | null {
  const token = (req.cookies as Record<string, string> | undefined)?.[AUTH_COOKIE];
  if (!token) return null;
  const payload = jwt.verify(token, secret, { algorithms: ['HS256'] }) as { sub?: string };
  const id = Number(payload.sub);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function requireAuth(loadUser: UserLoader, secret: string): RequestHandler {
  return async (req, _res, next) => {
    let id: number | null;
    try {
      id = tokenUserId(req, secret);
    } catch {
      return next(new HttpError(401, 'Your session has expired. Please sign in again'));
    }
    if (id === null) return next(new HttpError(401, 'Please sign in'));

    const user = await loadUser(id);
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

export function signSession(userId: number, secret: string): string {
  return jwt.sign({}, secret, { subject: String(userId), expiresIn: '12h', algorithm: 'HS256' });
}
