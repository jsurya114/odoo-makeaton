// Start-up only: read settings, connect, listen on the port.

import { createApp } from './app.ts';
import { loadConfig } from './lib/config.ts';
import { createDb } from './lib/db.ts';
import { publish, startEventListener, type Notifier } from './lib/events.ts';
import { logger } from './lib/logger.ts';
import { createRateLimiter } from './lib/rate-limit.ts';
import { createPhotoStorage } from './lib/uploads.ts';
import { createEventHub } from './lib/sse.ts';
import { createUserLoader } from './middleware/auth.ts';
import { createUserFinder } from './modules/auth/auth.queries.ts';
import { createSessionStore } from './modules/auth/sessions.queries.ts';
import { hashSecret } from './modules/auth/auth.service.ts';
import { createBooking } from './modules/bookings/bookings.service.ts';
import { createFarmerPortalStore } from './modules/farmer-portal/farmer-portal.queries.ts';
import { createFarmerPortalService } from './modules/farmer-portal/farmer-portal.service.ts';
import { createFarmersStore } from './modules/farmers/farmers.queries.ts';
import { createFarmersService } from './modules/farmers/farmers.service.ts';
import { createMachinesStore } from './modules/machines/machines.queries.ts';
import { createMachinesService } from './modules/machines/machines.service.ts';
import { createPartnersStore } from './modules/partners/partners.queries.ts';
import { createPartnersService } from './modules/partners/partners.service.ts';
import { createSignupsStore } from './modules/signups/signups.queries.ts';
import { createSignupsService } from './modules/signups/signups.service.ts';
import { createMaintenanceStore } from './modules/maintenance/maintenance.queries.ts';
import { createMaintenanceService } from './modules/maintenance/maintenance.service.ts';
import { createPartsStore } from './modules/parts/parts.queries.ts';
import { createPartsService } from './modules/parts/parts.service.ts';
import { createPlaceSearch } from './modules/farmers/place-search.ts';
import { createVillagesStore } from './modules/farmers/villages.queries.ts';
import { createVillagesService } from './modules/farmers/villages.service.ts';
import { createFieldCashStore } from './modules/field-cash/field-cash.queries.ts';
import { createFieldCashService } from './modules/field-cash/field-cash.service.ts';
import { createDashboardStore } from './modules/dashboard/dashboard.queries.ts';
import { createDashboardService } from './modules/dashboard/dashboard.service.ts';
import { createSharesStore } from './modules/dashboard/shares.queries.ts';
import { createSharesService } from './modules/dashboard/shares.service.ts';
import { createFuelStore } from './modules/fuel/fuel.queries.ts';
import { createFuelService } from './modules/fuel/fuel.service.ts';
import { createJobCardsStore } from './modules/job-cards/job-cards.queries.ts';
import { createJobCardsService } from './modules/job-cards/job-cards.service.ts';
import { createRateFinder } from './modules/billing/billing.queries.ts';
import { createInvoiceQueries } from './modules/billing/invoices.queries.ts';
import { createInvoiceService } from './modules/billing/invoices.service.ts';
import { createKhataQueries } from './modules/khata/khata.queries.ts';
import { createKhataService } from './modules/khata/khata.service.ts';
import { createPaymentClaimsStore } from './modules/payment-claims/payment-claims.queries.ts';
import { createPaymentClaimsService } from './modules/payment-claims/payment-claims.service.ts';
import { createPaymentQueries } from './modules/payments/payments.queries.ts';
import { createPaymentService } from './modules/payments/payments.service.ts';
import { createToolCheckoutQueries } from './modules/tools/tool-checkouts.queries.ts';
import { createToolCheckoutService } from './modules/tools/tools.service.ts';
import { createOutboxStore } from './modules/outbox/outbox.queries.ts';
import { createOutboxService } from './modules/outbox/outbox.service.ts';
import { createRemindersStore } from './modules/reminders/reminders.queries.ts';
import { createRemindersService } from './modules/reminders/reminders.service.ts';
import { createRequestsStore } from './modules/requests/requests.queries.ts';
import { createRequestsService } from './modules/requests/requests.service.ts';

const config = loadConfig();
const db = createDb(config.DATABASE_URL);
const hub = createEventHub();
startEventListener(config.DATABASE_URL, hub);
// Every module announces its changes through the same function.
const notify: Notifier = (event) => publish(db, event);
const toolCheckouts = createToolCheckoutService(createToolCheckoutQueries(db), createRateFinder(db), notify);
const farmers = createFarmersService(createFarmersStore(db), notify);
const outbox = createOutboxService(createOutboxStore(db), notify);
const requests = createRequestsService(createRequestsStore(db), farmers, outbox, notify);
// An empty PLACE_SEARCH_URL switches the map search off; the village pickers then use our own villages only.
const villages = createVillagesService(
  createVillagesStore(db),
  config.PLACE_SEARCH_URL
    ? createPlaceSearch({ url: config.PLACE_SEARCH_URL, userAgent: config.PLACE_SEARCH_USER_AGENT })
    : undefined,
);

const farmerPortalStore = createFarmerPortalStore(db);
const invoiceQueries = createInvoiceQueries(db);

const jobCards = createJobCardsService(
  createJobCardsStore(db),
  createPhotoStorage(config.UPLOAD_DIR),
  notify,
  () => new Date(),
  requests.offerStrawReaper,
  farmerPortalStore.findFarmerId,
);

const dashboard = createDashboardService(createDashboardStore(db));
const machinesStore = createMachinesStore(db);
const machines = createMachinesService(machinesStore, notify);

const app = createApp({
  secret: config.JWT_SECRET,
  webOrigin: config.WEB_ORIGIN,
  secureCookie: process.env.NODE_ENV === 'production',
  sessions: createSessionStore(db),
  findUser: createUserFinder(db),
  loadUser: createUserLoader(db),
  invoices: createInvoiceService(invoiceQueries, notify),
  payments: createPaymentService(createPaymentQueries(db), notify),
  khata: createKhataService(createKhataQueries(db)),
  paymentClaims: createPaymentClaimsService({
    store: createPaymentClaimsStore(db),
    findFarmerId: farmerPortalStore.findFarmerId,
    findInvoice: invoiceQueries.get,
    notify,
  }),
  limiter: createRateLimiter(5, 15 * 60 * 1000),
  accountLimiter: createRateLimiter(20, 15 * 60 * 1000),
  hub,
  db,
  toolCheckouts,
  farmers,
  farmerPortal: {
    service: createFarmerPortalService({
      store: farmerPortalStore,
      farmers,
      createBooking: (input, actor, limits) => createBooking(db, input, actor, limits),
      hashSecret,
      notify,
    }),
    signupLimiter: createRateLimiter(5, 60 * 60 * 1000),
  },
  villages,
  outbox,
  reminders: createRemindersService(createRemindersStore(db), outbox),
  requests,
  machines,
  maintenance: createMaintenanceService(createMaintenanceStore(db)),
  parts: createPartsService(createPartsStore(db), notify),
  jobCards,
  fieldCash: createFieldCashService(createFieldCashStore(db), jobCards, notify),
  fuel: createFuelService(createFuelStore(db), jobCards, notify),
  dashboard,
  shares: createSharesService(createSharesStore(db), dashboard),
  partners: {
    service: createPartnersService({
      store: createPartnersStore(db),
      notify,
      hashSecret,
      findMachineType: (id) => machinesStore.findType(id),
    }),
    listMachineTypes: machines.listTypes,
    signupLimiter: createRateLimiter(5, 60 * 60 * 1000),
  },
  signups: {
    service: createSignupsService({ store: createSignupsStore(db), notify, hashSecret }),
    signupLimiter: createRateLimiter(5, 60 * 60 * 1000),
  },
});

app.listen(config.PORT, () => {
  logger.info('API listening', { port: config.PORT });
});
