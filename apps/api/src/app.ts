// Builds the Express app and mounts routes. No start-up here, so tests can use it directly.

import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type { RateLimiter } from './lib/rate-limit.ts';
import type { EventHub } from './lib/sse.ts';
import { requireAuth, type UserLoader } from './middleware/auth.ts';
import { errorHandler, notFoundHandler } from './middleware/error-handler.ts';
import type { UserFinder } from './modules/auth/auth.queries.ts';
import { authRouter } from './modules/auth/auth.routes.ts';
import { eventsRouter } from './modules/events/events.routes.ts';
import { farmersRouter } from './modules/farmers/farmers.routes.ts';
import type { FarmersService } from './modules/farmers/farmers.service.ts';
import { fieldCashRouter } from './modules/field-cash/field-cash.routes.ts';
import type { FieldCashService } from './modules/field-cash/field-cash.service.ts';
import { fuelRouter } from './modules/fuel/fuel.routes.ts';
import type { FuelService } from './modules/fuel/fuel.service.ts';
import { healthRouter } from './modules/health/health.routes.ts';
import { jobCardsRouter } from './modules/job-cards/job-cards.routes.ts';
import type { JobCardsService } from './modules/job-cards/job-cards.service.ts';
import { outboxRouter } from './modules/outbox/outbox.routes.ts';
import type { OutboxService } from './modules/outbox/outbox.service.ts';
import { requestsRouter } from './modules/requests/requests.routes.ts';
import type { RequestsService } from './modules/requests/requests.service.ts';
import { toolsRouter, type ToolCheckoutService } from './modules/tools/tools.routes.ts';

export interface AppDeps {
  secret: string;
  secureCookie: boolean;
  findUser: UserFinder;
  loadUser: UserLoader;
  limiter: RateLimiter;
  accountLimiter: RateLimiter;
  hub: EventHub;
  /** Each feature module is optional here so its tests mount only what they need. */
  farmers?: FarmersService;
  outbox?: OutboxService;
  requests?: RequestsService;
  jobCards?: JobCardsService;
  fieldCash?: FieldCashService;
  fuel?: FuelService;
  toolCheckouts?: ToolCheckoutService;
}

/** Without deps only /api/health is mounted, which is enough for tests of the error handling. */
export function createApp(deps?: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  // The web app is served from the same origin (a dev proxy or the production server), so no CORS is needed.
  app.set('trust proxy', 'loopback');
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api', healthRouter());
  if (deps) {
    app.use('/api', authRouter(deps));
    app.use('/api', eventsRouter(deps.hub, requireAuth(deps.loadUser, deps.secret)));
    const authenticate = requireAuth(deps.loadUser, deps.secret);
    if (deps.farmers) app.use('/api', farmersRouter(deps.farmers, authenticate));
    if (deps.outbox) app.use('/api', outboxRouter(deps.outbox, authenticate));
    if (deps.requests) app.use('/api', requestsRouter(deps.requests, authenticate));
    if (deps.jobCards) app.use('/api', jobCardsRouter(deps.jobCards, authenticate));
    if (deps.fieldCash) app.use('/api', fieldCashRouter(deps.fieldCash, authenticate));
    if (deps.fuel) app.use('/api', fuelRouter(deps.fuel, authenticate));
    if (deps.toolCheckouts) app.use('/api', toolsRouter(deps.toolCheckouts, deps.loadUser, deps.secret));
    // Feature modules are mounted here as they land.
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
