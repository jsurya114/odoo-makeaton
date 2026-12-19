// The Inversify composition root resolves each module service from its dependencies.

import type { Kysely } from 'kysely';
import { describe, expect, it } from 'vitest';
import type { Database } from './lib/db.ts';
import { createAppContainer } from './container.ts';

describe('application container', () => {
  it('resolves invoice, payment and khata services from the shared database binding', () => {
    const services = createAppContainer({} as Kysely<Database>, async () => undefined);

    expect(services.invoices.create).toBeTypeOf('function');
    expect(services.invoices.get).toBeTypeOf('function');
    expect(services.payments.record).toBeTypeOf('function');
    expect(services.khata.get).toBeTypeOf('function');
  });
});
