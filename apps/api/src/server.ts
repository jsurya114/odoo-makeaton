// Start-up only: read settings, connect, listen on the port.

import { createApp } from './app.ts';
import { loadConfig } from './lib/config.ts';
import { createDb } from './lib/db.ts';
import { publish, startEventListener, type Notifier } from './lib/events.ts';
import { logger } from './lib/logger.ts';
import { createRateLimiter } from './lib/rate-limit.ts';
import { createEventHub } from './lib/sse.ts';
import { createUserLoader } from './middleware/auth.ts';
import { createUserFinder } from './modules/auth/auth.queries.ts';
import { createFarmersStore } from './modules/farmers/farmers.queries.ts';
import { createFarmersService } from './modules/farmers/farmers.service.ts';
import { createMaintenanceStore } from './modules/maintenance/maintenance.queries.ts';
import { createMaintenanceService } from './modules/maintenance/maintenance.service.ts';
import { createOutboxStore } from './modules/outbox/outbox.queries.ts';
import { createOutboxService } from './modules/outbox/outbox.service.ts';
import { createPartsStore } from './modules/parts/parts.queries.ts';
import { createPartsService } from './modules/parts/parts.service.ts';
import { createRequestsStore } from './modules/requests/requests.queries.ts';
import { createRequestsService } from './modules/requests/requests.service.ts';
import { createRateFinder } from './modules/billing/billing.queries.ts';
import { createToolCheckoutQueries } from './modules/tools/tool-checkouts.queries.ts';
import { createToolCheckoutService } from './modules/tools/tools.service.ts';

const config = loadConfig();
const db = createDb(config.DATABASE_URL);
const hub = createEventHub();
startEventListener(config.DATABASE_URL, hub);

// Every module announces its changes through the same function.
const notify: Notifier = (event) => publish(db, event);
const farmers = createFarmersService(createFarmersStore(db), notify);
const outbox = createOutboxService(createOutboxStore(db), notify);
const toolCheckouts = createToolCheckoutService(createToolCheckoutQueries(db), createRateFinder(db), notify);

const app = createApp({
  secret: config.JWT_SECRET,
  secureCookie: process.env.NODE_ENV === 'production',
  findUser: createUserFinder(db),
  loadUser: createUserLoader(db),
  limiter: createRateLimiter(5, 15 * 60 * 1000),
  accountLimiter: createRateLimiter(20, 15 * 60 * 1000),
  hub,
  farmers,
  outbox,
  requests: createRequestsService(createRequestsStore(db), farmers, outbox, notify),
  maintenance: createMaintenanceService(createMaintenanceStore(db), outbox, notify),
  parts: createPartsService(createPartsStore(db), notify),
  toolCheckouts,
});

app.listen(config.PORT, () => {
  logger.info('API listening', { port: config.PORT });
});
