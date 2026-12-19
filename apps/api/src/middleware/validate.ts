// Validates part of a request with a shared Zod schema. Parsed values are kept on req.validated (declared in
// auth.ts with the other request fields), because Express 5 makes req.query read-only.

import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

export type RequestPart = 'body' | 'query' | 'params';

export function validate(schema: ZodType, part: RequestPart = 'body'): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req[part]);
    if (!result.success) return next(result.error);
    req.validated = { ...req.validated, [part]: result.data };
    next();
  };
}
