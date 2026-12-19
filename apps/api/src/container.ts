// The API composition root binds database-backed module services with Inversify.

import 'reflect-metadata';
import { Container } from 'inversify';
import type { Kysely } from 'kysely';
import type { Database } from './lib/db.ts';
import type { LiveEvent } from './lib/sse.ts';
import { createInvoiceQueries } from './modules/billing/invoices.queries.ts';
import { createInvoiceService } from './modules/billing/invoices.service.ts';
import { createKhataQueries } from './modules/khata/khata.queries.ts';
import { createKhataService } from './modules/khata/khata.service.ts';
import { createPaymentQueries } from './modules/payments/payments.queries.ts';
import { createPaymentService } from './modules/payments/payments.service.ts';

export type Notifier = (event: LiveEvent) => Promise<void>;

const TYPES = {
  database: Symbol.for('dharti.database'),
  notifier: Symbol.for('dharti.notifier'),
  invoiceRepository: Symbol.for('dharti.billing.invoiceRepository'),
  invoiceService: Symbol.for('dharti.billing.invoiceService'),
  paymentRepository: Symbol.for('dharti.payments.repository'),
  paymentService: Symbol.for('dharti.payments.service'),
  khataRepository: Symbol.for('dharti.khata.repository'),
  khataService: Symbol.for('dharti.khata.service'),
};

export function createAppContainer(db: Kysely<Database>, notify: Notifier) {
  const container = new Container();
  container.bind<Kysely<Database>>(TYPES.database).toConstantValue(db);
  container.bind<Notifier>(TYPES.notifier).toConstantValue(notify);

  container
    .bind(TYPES.invoiceRepository)
    .toDynamicValue((context) => createInvoiceQueries(context.get<Kysely<Database>>(TYPES.database)))
    .inSingletonScope();
  container
    .bind(TYPES.invoiceService)
    .toDynamicValue((context) =>
      createInvoiceService(context.get(TYPES.invoiceRepository), context.get<Notifier>(TYPES.notifier)),
    )
    .inSingletonScope();

  container
    .bind(TYPES.paymentRepository)
    .toDynamicValue((context) => createPaymentQueries(context.get<Kysely<Database>>(TYPES.database)))
    .inSingletonScope();
  container
    .bind(TYPES.paymentService)
    .toDynamicValue((context) =>
      createPaymentService(context.get(TYPES.paymentRepository), context.get<Notifier>(TYPES.notifier)),
    )
    .inSingletonScope();

  container
    .bind(TYPES.khataRepository)
    .toDynamicValue((context) => createKhataQueries(context.get<Kysely<Database>>(TYPES.database)))
    .inSingletonScope();
  container
    .bind(TYPES.khataService)
    .toDynamicValue((context) => createKhataService(context.get(TYPES.khataRepository)))
    .inSingletonScope();

  return {
    invoices: container.get<ReturnType<typeof createInvoiceService>>(TYPES.invoiceService),
    payments: container.get<ReturnType<typeof createPaymentService>>(TYPES.paymentService),
    khata: container.get<ReturnType<typeof createKhataService>>(TYPES.khataService),
  };
}
