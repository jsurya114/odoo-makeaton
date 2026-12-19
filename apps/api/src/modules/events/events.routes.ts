// GET /api/events: the live stream. Every event goes to every subscriber, so only the business's own people may
// listen: owner, staff and operators. Partners and farmers sign up publicly and
// get 403; their screens refetch on their own.

import { Router, type RequestHandler } from 'express';
import type { EventHub } from '../../lib/sse.ts';
import { requireRole } from '../../middleware/auth.ts';

export function eventsRouter(hub: EventHub, auth: RequestHandler): Router {
  const router = Router();
  router.get('/events', auth, requireRole('owner', 'staff', 'operator'), (req, res) => {
    const unsubscribe = hub.subscribe(res);
    req.on('close', unsubscribe);
  });
  return router;
}
