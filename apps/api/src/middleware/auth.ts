// Reads the JWT from an httpOnly cookie and enforces roles. Login itself is added with issue #7's auth module.

import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { HttpError } from '../lib/http-error.ts';

export type Role = 'owner' | 'office' | 'operator';

export interface AuthUser {
  id: number;
  role: Role;
}

export const AUTH_COOKIE = 'dharti_session';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export function requireAuth(secret: string): RequestHandler {
  return (req, _res, next) => {
    const token = (req.cookies as Record<string, string> | undefined)?.[AUTH_COOKIE];
    if (!token) return next(new HttpError(401, 'Please sign in'));
    try {
      const payload = jwt.verify(token, secret) as { sub?: string; role?: Role };
      if (!payload.sub || !payload.role) throw new Error('bad token');
      req.user = { id: Number(payload.sub), role: payload.role };
      next();
    } catch {
      next(new HttpError(401, 'Your session has expired. Please sign in again'));
    }
  };
}

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'Please sign in'));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, 'You are not allowed to do this'));
    next();
  };
}

export function signSession(user: AuthUser, secret: string): string {
  return jwt.sign({ role: user.role }, secret, { subject: String(user.id), expiresIn: '12h' });
}
