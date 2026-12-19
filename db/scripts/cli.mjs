// Cross-platform npm entry points for issue #2. Connection secrets stay in env.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  assertReset,
  checkConstraints,
  databaseUrl,
  ensureDatabase,
  migrate,
  reset,
  root,
  seed,
  withClient,
  withLock,
  withTestDatabase,
} from './database.mjs';

try {
  const command = process.argv[2];
  if (command === 'check') {
    await withTestDatabase(async (client) => {
      await withLock(client, async () => {
        await migrate(client);
        await seed(client);
        await checkConstraints(client);
      });
    });
  } else if (command === 'types') {
    const url = databaseUrl();
    if (process.argv.slice(3).some((argument) => argument !== '--verify')) {
      throw new Error('db:types accepts only --verify; connection settings come from .env.');
    }
    const cli = fileURLToPath(import.meta.resolve('kysely-codegen/dist/cli/bin.js'));
    // The generator reads only the URL checked above: no query options, local host only.
    const result = spawnSync(process.execPath, [cli, ...process.argv.slice(3)], {
      cwd: root,
      env: { ...process.env, DATABASE_URL: url.href },
      stdio: 'inherit',
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error('Kysely type generation failed.');
  } else if (command === 'migrate' || command === 'reset') {
    const url = databaseUrl();
    if (command === 'reset') {
      const index = process.argv.indexOf('--confirm');
      assertReset(url, index < 0 ? undefined : process.argv[index + 1]);
      await ensureDatabase(url);
    }
    await withClient(url, async (client) => {
      await withLock(client, async () => {
        if (command === 'reset') {
          await reset(client);
          await checkConstraints(client);
        } else {
          await migrate(client);
        }
      });
    });
  } else {
    throw new Error('Expected migrate, reset, types or check.');
  }
} catch (error) {
  // Driver errors can include connection details; report a bounded diagnostic.
  const message = error instanceof Error ? error.message : 'Database command failed.';
  const url = process.env.DATABASE_URL;
  process.stderr.write(`${url ? message.replaceAll(url, '[DATABASE_URL]') : message}\n`);
  process.exitCode = 1;
}
