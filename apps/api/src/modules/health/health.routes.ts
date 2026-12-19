// GET /api/health: tells the demo and any monitor that the API is up.

import { Router } from 'express';

export function healthRouter(): Router {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });
  return router;
}
