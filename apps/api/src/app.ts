// Builds the Express app and mounts routes. No start-up here, so tests can use it directly.

import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type { Kysely } from 'kysely';
import type { Database } from './lib/db.ts';
import type { RateLimiter } from './lib/rate-limit.ts';
import type { EventHub } from './lib/sse.ts';
import { requireAuth, type UserLoader } from './middleware/auth.ts';
import { allowWebOrigin } from './middleware/cors.ts';
import { errorHandler, notFoundHandler } from './middleware/error-handler.ts';
import type { UserFinder } from './modules/auth/auth.queries.ts';
import { authRouter } from './modules/auth/auth.routes.ts';
import { createMemorySessionStore, type SessionStore } from './modules/auth/sessions.queries.ts';
import { billingRouter } from './modules/billing/invoices.routes.ts';
import type { InvoiceService } from './modules/billing/invoices.service.ts';
import { khataRouter } from './modules/khata/khata.routes.ts';
import type { KhataService } from './modules/khata/khata.service.ts';
import { paymentsRouter } from './modules/payments/payments.routes.ts';
import type { PaymentService } from './modules/payments/payments.service.ts';
import { eventsRouter } from './modules/events/events.routes.ts';
import { bookingsRouter } from './modules/bookings/bookings.routes.ts';
import {
  farmerPortalRouter,
  type FarmerPortalRouterOptions,
} from './modules/farmer-portal/farmer-portal.routes.ts';
import { farmersRouter } from './modules/farmers/farmers.routes.ts';
import type { FarmersService } from './modules/farmers/farmers.service.ts';
import { villagesRouter } from './modules/farmers/villages.routes.ts';
import type { VillagesService } from './modules/farmers/villages.service.ts';
import { fieldCashRouter } from './modules/field-cash/field-cash.routes.ts';
import type { FieldCashService } from './modules/field-cash/field-cash.service.ts';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.ts';
import type { DashboardService } from './modules/dashboard/dashboard.service.ts';
import { sharesRouter } from './modules/dashboard/shares.routes.ts';
import type { SharesService } from './modules/dashboard/shares.service.ts';
import { fuelRouter } from './modules/fuel/fuel.routes.ts';
import type { FuelService } from './modules/fuel/fuel.service.ts';
import { healthRouter } from './modules/health/health.routes.ts';
import { jobCardsRouter } from './modules/job-cards/job-cards.routes.ts';
import type { JobCardsService } from './modules/job-cards/job-cards.service.ts';
import { toolsRouter, type ToolCheckoutService } from './modules/tools/tools.routes.ts';
import { outboxRouter } from './modules/outbox/outbox.routes.ts';
import type { OutboxService } from './modules/outbox/outbox.service.ts';
import { remindersRouter } from './modules/reminders/reminders.routes.ts';
import type { RemindersService } from './modules/reminders/reminders.service.ts';
import { requestsRouter } from './modules/requests/requests.routes.ts';
import type { RequestsService } from './modules/requests/requests.service.ts';
import { machinesRouter } from './modules/machines/machines.routes.ts';
import type { MachinesService } from './modules/machines/machines.service.ts';
import { maintenanceRouter } from './modules/maintenance/maintenance.routes.ts';
import type { MaintenanceService } from './modules/maintenance/maintenance.service.ts';
import { paymentClaimsRouter } from './modules/payment-claims/payment-claims.routes.ts';
import type { PaymentClaimsService } from './modules/payment-claims/payment-claims.service.ts';
import { partnersRouter, type PartnersRouterOptions } from './modules/partners/partners.routes.ts';
import { signupsRouter, type SignupsRouterOptions } from './modules/signups/signups.routes.ts';
import { partsRouter } from './modules/parts/parts.routes.ts';
import type { PartsService } from './modules/parts/parts.service.ts';

export interface AppDeps {
  secret: string;
  /** The web app's origin, the only one given CORS headers. Leave out in tests that do not need CORS. */
  webOrigin?: string;
  secureCookie: boolean;
  /** The sign-in sessions behind refresh tokens. Tests that do not care leave it out and get an in-memory one. */
  sessions?: SessionStore;
  findUser: UserFinder;
  loadUser: UserLoader;
  limiter: RateLimiter;
  accountLimiter: RateLimiter;
  invoices?: InvoiceService;
  payments?: PaymentService;
  khata?: KhataService;
  paymentClaims?: PaymentClaimsService;
  hub: EventHub;
  /** Mounts the booking routes; leave out in tests that do not need them. */
  db?: Kysely<Database>;
  /** Each feature module is optional here so its tests mount only what they need. */
  farmers?: FarmersService;
  farmerPortal?: Pick<FarmerPortalRouterOptions, 'service' | 'signupLimiter'>;
  villages?: VillagesService;
  toolCheckouts?: ToolCheckoutService;
  outbox?: OutboxService;
  reminders?: RemindersService;
  requests?: RequestsService;
  jobCards?: JobCardsService;
  fieldCash?: FieldCashService;
  fuel?: FuelService;
  machines?: MachinesService;
  maintenance?: MaintenanceService;
  parts?: PartsService;
  dashboard?: DashboardService;
  shares?: SharesService;
  partners?: Pick<PartnersRouterOptions, 'service' | 'listMachineTypes' | 'signupLimiter'>;
  signups?: Pick<SignupsRouterOptions, 'service' | 'signupLimiter'>;
}

/** Without deps only /api/health is mounted, which is enough for tests of the error handling. */
export function createApp(deps?: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  // The web app usually reaches the API through the same origin (the Vite proxy in dev). When it is
  // served from its own origin instead, only that origin may call the API from a browser.
  if (deps?.webOrigin) app.use(allowWebOrigin(deps.webOrigin));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api', healthRouter());
  if (deps) {
    const sessions = deps.sessions ?? createMemorySessionStore();
    app.use('/api', authRouter({ ...deps, sessions }));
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
    if (deps.villages) app.use('/api', villagesRouter(deps.villages, authenticate));
    if (deps.farmers) app.use('/api', farmersRouter(deps.farmers, authenticate));
    if (deps.farmerPortal)
      app.use(
        '/api',
        farmerPortalRouter({
          ...deps.farmerPortal,
          authenticate,
        }),
      );
    if (deps.paymentClaims) app.use('/api', paymentClaimsRouter(deps.paymentClaims, authenticate));
    if (deps.db) app.use('/api', bookingsRouter(deps.db, authenticate));
    if (deps.toolCheckouts) app.use('/api', toolsRouter(deps.toolCheckouts, deps.loadUser, deps.secret));
    if (deps.outbox) app.use('/api', outboxRouter(deps.outbox, authenticate));
    if (deps.reminders) app.use('/api', remindersRouter(deps.reminders, authenticate));
    if (deps.requests) app.use('/api', requestsRouter(deps.requests, authenticate));
    if (deps.jobCards) app.use('/api', jobCardsRouter(deps.jobCards, authenticate));
    if (deps.fieldCash) app.use('/api', fieldCashRouter(deps.fieldCash, authenticate));
    if (deps.fuel) app.use('/api', fuelRouter(deps.fuel, authenticate));
    // Before the machines router, so /machines/:id does not read "service-due" as a machine id.
    if (deps.maintenance) app.use('/api', maintenanceRouter(deps.maintenance, authenticate));
    if (deps.machines) app.use('/api', machinesRouter(deps.machines, authenticate));
    if (deps.parts) app.use('/api', partsRouter(deps.parts, authenticate));
    // Before the dashboard router, so its owner guard is not the one that answers /dashboard/shares.
    if (deps.shares) app.use('/api', sharesRouter(deps.shares, authenticate));
    if (deps.dashboard) app.use('/api', dashboardRouter(deps.dashboard, authenticate));
    if (deps.partners)
      app.use(
        '/api',
        partnersRouter({
          ...deps.partners,
          authenticate,
          secret: deps.secret,
          secureCookie: deps.secureCookie,
          sessions,
        }),
      );
    if (deps.signups) app.use('/api', signupsRouter({ ...deps.signups, authenticate }));
    // Feature modules are mounted here as they land.
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
