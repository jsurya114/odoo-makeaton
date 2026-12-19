// GET /api/events: the live stream. Needs a signed-in user, like every other route.

import { Router, type RequestHandler } from 'express';
import type { EventHub } from '../../lib/sse.ts';

export function eventsRouter(hub: EventHub, auth: RequestHandler): Router {
  const router = Router();
  router.get('/events', auth, (req, res) => {
    const unsubscribe = hub.subscribe(res);
    req.on('close', unsubscribe);
  });
  return router;
}
