// Builds the Express app and mounts routes. No start-up here, so tests can use it directly.

import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type { Kysely } from 'kysely';
import type { Database } from './lib/db.ts';
import type { RateLimiter } from './lib/rate-limit.ts';
import type { EventHub } from './lib/sse.ts';
import { requireAuth, type UserLoader } from './middleware/auth.ts';
import { errorHandler, notFoundHandler } from './middleware/error-handler.ts';
import type { UserFinder } from './modules/auth/auth.queries.ts';
import { authRouter } from './modules/auth/auth.routes.ts';
import { billingRouter } from './modules/billing/invoices.routes.ts';
import type { InvoiceService } from './modules/billing/invoices.service.ts';
import { khataRouter } from './modules/khata/khata.routes.ts';
import type { KhataService } from './modules/khata/khata.service.ts';
import { paymentsRouter } from './modules/payments/payments.routes.ts';
import type { PaymentService } from './modules/payments/payments.service.ts';
import { eventsRouter } from './modules/events/events.routes.ts';
import { bookingsRouter } from './modules/bookings/bookings.routes.ts';
import { farmersRouter } from './modules/farmers/farmers.routes.ts';
import type { FarmersService } from './modules/farmers/farmers.service.ts';
import { healthRouter } from './modules/health/health.routes.ts';
import { toolsRouter, type ToolCheckoutService } from './modules/tools/tools.routes.ts';

export interface AppDeps {
  secret: string;
  secureCookie: boolean;
  findUser: UserFinder;
  loadUser: UserLoader;
  limiter: RateLimiter;
  accountLimiter: RateLimiter;
  invoices?: InvoiceService;
  payments?: PaymentService;
  khata?: KhataService;
  hub: EventHub;
  /** Mounts the booking routes; leave out in tests that do not need them. */
  db?: Kysely<Database>;
  /** Each feature module is optional here so its tests mount only what they need. */
  farmers?: FarmersService;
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
    if (deps.invoices)
      app.use(
        '/api',
        billingRouter({ service: deps.invoices, loadUser: deps.loadUser, secret: deps.secret }),
      );
    if (deps.payments)
      app.use(
        '/api',
        paymentsRouter({ service: deps.payments, loadUser: deps.loadUser, secret: deps.secret }),
      );
    if (deps.khata)
      app.use('/api', khataRouter({ service: deps.khata, loadUser: deps.loadUser, secret: deps.secret }));
    app.use('/api', eventsRouter(deps.hub, requireAuth(deps.loadUser, deps.secret)));
    const authenticate = requireAuth(deps.loadUser, deps.secret);
    if (deps.farmers) app.use('/api', farmersRouter(deps.farmers, authenticate));
    if (deps.db) app.use('/api', bookingsRouter(deps.db, authenticate));
    if (deps.toolCheckouts) app.use('/api', toolsRouter(deps.toolCheckouts, deps.loadUser, deps.secret));
    // Feature modules are mounted here as they land, for example app.use('/api', farmersRouter(db)).
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
