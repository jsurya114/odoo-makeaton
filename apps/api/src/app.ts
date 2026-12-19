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
import { healthRouter } from './modules/health/health.routes.ts';
import { billingRouter } from './modules/billing/invoices.routes.ts';
import type { InvoiceService } from './modules/billing/invoices.service.ts';
import { khataRouter } from './modules/khata/khata.routes.ts';
import type { KhataService } from './modules/khata/khata.service.ts';
import { paymentsRouter } from './modules/payments/payments.routes.ts';
import type { PaymentService } from './modules/payments/payments.service.ts';

export interface AppDeps {
  secret: string;
  secureCookie: boolean;
  findUser: UserFinder;
  loadUser: UserLoader;
  limiter: RateLimiter;
  accountLimiter: RateLimiter;
  hub: EventHub;
  invoices?: InvoiceService;
  payments?: PaymentService;
  khata?: KhataService;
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
    // Feature modules are mounted here as they land, for example app.use('/api', farmersRouter(db)).
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
