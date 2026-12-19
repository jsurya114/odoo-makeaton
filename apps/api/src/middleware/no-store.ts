// Keeps personal and money data out of browser and proxy caches (docs/engineering-standards.md section 8).

import type { RequestHandler } from 'express';

export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};
