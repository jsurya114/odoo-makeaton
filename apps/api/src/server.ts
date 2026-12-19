// Start-up only: read settings, connect, listen on the port.

import { createApp } from './app.ts';
import { loadConfig } from './lib/config.ts';
import { createDb } from './lib/db.ts';
import { publish, startEventListener } from './lib/events.ts';
import { logger } from './lib/logger.ts';
import { createRateLimiter } from './lib/rate-limit.ts';
import { createEventHub, type LiveEvent } from './lib/sse.ts';
import { createUserLoader } from './middleware/auth.ts';
import { createUserFinder } from './modules/auth/auth.queries.ts';
import { createFarmersStore } from './modules/farmers/farmers.queries.ts';
import { createFarmersService } from './modules/farmers/farmers.service.ts';
import { createRateFinder } from './modules/billing/billing.queries.ts';
import { createInvoiceQueries } from './modules/billing/invoices.queries.ts';
import { createInvoiceService } from './modules/billing/invoices.service.ts';
import { createKhataQueries } from './modules/khata/khata.queries.ts';
import { createKhataService } from './modules/khata/khata.service.ts';
import { createPaymentQueries } from './modules/payments/payments.queries.ts';
import { createPaymentService } from './modules/payments/payments.service.ts';
import { createToolCheckoutQueries } from './modules/tools/tool-checkouts.queries.ts';
import { createToolCheckoutService } from './modules/tools/tools.service.ts';

const config = loadConfig();
const db = createDb(config.DATABASE_URL);
const notify = (event: LiveEvent) => publish(db, event);
const hub = createEventHub();
startEventListener(config.DATABASE_URL, hub);
const toolCheckouts = createToolCheckoutService(
  createToolCheckoutQueries(db),
  createRateFinder(db),
  (event) => publish(db, event),
);

const app = createApp({
  secret: config.JWT_SECRET,
  secureCookie: process.env.NODE_ENV === 'production',
  findUser: createUserFinder(db),
  loadUser: createUserLoader(db),
  invoices: createInvoiceService(createInvoiceQueries(db), notify),
  payments: createPaymentService(createPaymentQueries(db), notify),
  khata: createKhataService(createKhataQueries(db)),
  limiter: createRateLimiter(5, 15 * 60 * 1000),
  accountLimiter: createRateLimiter(20, 15 * 60 * 1000),
  hub,
  db,
  farmers: createFarmersService(createFarmersStore(db), (event) => publish(db, event)),
  toolCheckouts,
});

app.listen(config.PORT, () => {
  logger.info('API listening', { port: config.PORT });
});
