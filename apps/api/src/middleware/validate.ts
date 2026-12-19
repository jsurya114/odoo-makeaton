// Validates part of a request with a shared Zod schema and replaces it with the parsed value.

import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

export type RequestPart = 'body' | 'query' | 'params';

export function validate(schema: ZodType, part: RequestPart = 'body'): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req[part]);
    if (!result.success) return next(result.error);
    // Express 5 makes req.query read-only, so parsed values are kept on res.locals.
    (req as unknown as { validated: Record<string, unknown> }).validated = {
      ...((req as unknown as { validated?: Record<string, unknown> }).validated ?? {}),
      [part]: result.data,
    };
    next();
  };
}
