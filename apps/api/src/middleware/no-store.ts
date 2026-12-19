// For responses that hold phone numbers, money or live schedules: no browser or proxy keeps a copy
// (engineering standards section 8). Mount it on the module's path, after the auth guard.

import type { RequestHandler } from 'express';

export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};
