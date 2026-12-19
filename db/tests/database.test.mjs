// Exercise migration failure recovery and the real PostgreSQL constraint suite.
// Every database fixture is created under a unique name and dropped afterwards.
import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { USER_ROLES } from '@dharti/shared';
import {
  assertReset,
  checkConstraints,
  connectionConfig,
  databaseUrl,
  migrate,
  migrationBody,
  reset,
  root,
  seed,
  withClient,
  withLock,
  withTestDatabase,
} from '../scripts/database.mjs';

const migrationFiles = (await readdir(`${root}db/migrations`)).filter((file) => file.endsWith('.sql')).sort();
const nextNumber = Math.max(...migrationFiles.map((file) => Number(file.slice(0, 4)))) + 1;
async function copyMigrations(/** @type {string} */ directory) {
  for (const file of migrationFiles) await copyFile(`${root}db/migrations/${file}`, `${directory}/${file}`);
}

async function countUsers(/** @type {pg.Client} */ client) {
  return (await client.query('SELECT count(*)::int AS count FROM app_user')).rows[0].count;
}

async function removeFixture(/** @type {string} */ directory) {
  if (!resolve(directory).startsWith(join(tmpdir(), 'dharti-migrations-'))) {
    throw new Error('Refusing to remove a directory outside the generated test fixtures.');
  }
  await rm(directory, { recursive: true });
}

describe('database tooling', () => {
  it('normalizes Windows checkouts and preserves PL/pgSQL blocks', () => {
    const sql = '-- migration\nBEGIN;\nCREATE TABLE example (id int);\nCOMMIT;\n';
    expect(migrationBody(sql)).toEqual(migrationBody(sql.replaceAll('\n', '\r\n')));
    expect(migrationBody(sql)).not.toMatch(/BEGIN;|COMMIT;/);
    expect(
      migrationBody('CREATE FUNCTION f() RETURNS void AS $$ BEGIN RETURN; END $$ LANGUAGE plpgsql;'),
    ).toContain('BEGIN RETURN;');
    expect(() => migrationBody('CREATE TABLE example(id int);\nROLLBACK;')).toThrow('transaction-control');
    expect(() => migrationBody('CREATE TABLE example(id int); COMMIT; SELECT 1;')).toThrow(
      'transaction-control',
    );
  });

  it('refuses every form of transaction control outside the one outer pair', () => {
    const refused = [
      'CREATE TABLE probe(id int); END; SELECT bad FROM probe;',
      'CREATE TABLE probe(id int);\nabort ;',
      'CREATE TABLE probe(id int); COMMIT AND CHAIN; SELECT 1;',
      'CREATE TABLE probe(id int); /* note */ COMMIT /* inline */; SELECT 1;',
      'CREATE TABLE probe(id int);\n-- note\nEND\n;',
      'CREATE TABLE probe_cr(id int); -- comment\rCOMMIT;\rSELECT bad FROM probe_cr;',
      'CREATE TABLE probe(id int); COMMIT;',
      'BEGIN; CREATE TABLE probe(id int);',
      'START TRANSACTION; CREATE TABLE probe(id int); COMMIT;',
      'BEGIN; SAVEPOINT a; RELEASE SAVEPOINT a; COMMIT;',
      'BEGIN; PREPARE TRANSACTION $$x$$; COMMIT;',
    ];
    for (const sql of refused) expect(() => migrationBody(sql), sql).toThrow('transaction-control');
    // Semicolons and keywords inside quotes, comments and function bodies are not statements.
    const kept = [
      "BEGIN; INSERT INTO note VALUES ('a; COMMIT; b', E'it\\'s; END;'); COMMIT;",
      'BEGIN; CREATE TABLE "end;" (id int); -- COMMIT;\nCOMMIT;',
      'BEGIN; /* outer /* nested; END; */ still comment */ SELECT 1; COMMIT;',
      'BEGIN; DO $body$ BEGIN PERFORM 1; END; $body$; COMMIT;',
      'BEGIN; CREATE FUNCTION f() RETURNS int AS $$ BEGIN RETURN 1; END $$ LANGUAGE plpgsql; COMMIT;',
    ];
    for (const sql of kept) expect(() => migrationBody(sql), sql).not.toThrow();
  });

  it('gives the driver exactly the local server it checked', () => {
    for (const option of ['?host=db.example.com', '?port=6543', '?host=/tmp', '?sslmode=disable', '#x']) {
      expect(() => databaseUrl(`postgres://user:secret@localhost:5432/dev${option}`), option).toThrow(
        'query options',
      );
    }
    // What pg would connect to, read from the client without opening a connection.
    const effective = (/** @type {string} */ value) =>
      /** @type {{ connectionParameters: Record<string, unknown> }} */ (
        /** @type {unknown} */ (new pg.Client(connectionConfig(databaseUrl(value))))
      ).connectionParameters;
    const before = process.env.PGHOST;
    const beforePort = process.env.PGPORT;
    process.env.PGHOST = 'db.example.com';
    process.env.PGPORT = '6543';
    try {
      expect(effective('postgres://u:p%40ss@localhost/dev')).toMatchObject({
        host: 'localhost',
        port: 5432,
        database: 'dev',
        password: 'p@ss',
      });
      const explicitPort = effective('postgres://[::1]:6000/dev');
      expect(explicitPort).toMatchObject({ host: '::1', port: 6000 });
      expect(explicitPort.port).toBe(connectionConfig(databaseUrl('postgres://[::1]:6000/dev')).port);
      expect(() => databaseUrl('postgres://localhost:0/dev')).toThrow('port');
      expect(() => connectionConfig(new URL('postgres://localhost:0/dev'))).toThrow('port');
    } finally {
      if (before === undefined) delete process.env.PGHOST;
      else process.env.PGHOST = before;
      if (beforePort === undefined) delete process.env.PGPORT;
      else process.env.PGPORT = beforePort;
    }
  });

  it('requires a named local database and explicit reset confirmation', () => {
    expect(() => databaseUrl('postgres://user:secret@remote.example/dev')).toThrow('local PostgreSQL');
    expect(() => databaseUrl('not-a-url')).toThrow('connection URL');
    expect(() => databaseUrl('postgres://localhost/')).toThrow('name a database');
    expect(() => assertReset(databaseUrl('postgres://localhost/postgres'), 'postgres')).toThrow('forbidden');
    const url = databaseUrl('postgres://localhost/agri_rental');
    expect(() => assertReset(url, undefined)).toThrow('--confirm agri_rental');
    expect(() => assertReset(url, 'another_database')).toThrow('--confirm agri_rental');
    expect(() => assertReset(url, 'agri_rental')).not.toThrow();
  });

  it('serializes concurrent migrations, skips repeats and passes every SQL check', async () => {
    await withTestDatabase(async (client, url) => {
      await Promise.all([
        withLock(client, () => migrate(client)),
        withClient(url, (other) => withLock(other, () => migrate(other))),
      ]);
      await withLock(client, () => migrate(client));
      expect(
        (await client.query('SELECT count(*)::int AS count FROM dharti_meta.migration')).rows[0].count,
      ).toBe(migrationFiles.length);
      expect(
        (
          await client.query(
            "SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'",
          )
        ).rows[0].count,
      ).toBeGreaterThanOrEqual(34);
      await seed(client);
      const usersAfterSeed = await countUsers(client);
      expect(await checkConstraints(client)).toBeGreaterThanOrEqual(17);
      // The checks roll back: their test users must not stay behind.
      expect(await countUsers(client)).toBe(usersAfterSeed);
      const roles = await client.query(
        "SELECT enumlabel FROM pg_enum WHERE enumtypid='user_role'::regtype ORDER BY enumsortorder",
      );
      expect(roles.rows.map((row) => row.enumlabel)).toEqual([...USER_ROLES]);
    });
  });

  it('rolls back a failed migration and allows a corrected retry', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dharti-migrations-'));
    try {
      await copyMigrations(directory);
      await withTestDatabase(async (client) => {
        await withLock(client, () => migrate(client, directory));
        const next = `${directory}/${String(nextNumber).padStart(4, '0')}_retry_probe.sql`;
        await writeFile(next, 'CREATE TABLE retry_probe (id int); SELECT missing_column FROM retry_probe;');
        await expect(withLock(client, () => migrate(client, directory))).rejects.toThrow();
        expect((await client.query("SELECT to_regclass('retry_probe') AS name")).rows[0].name).toBeNull();
        expect(
          (await client.query('SELECT count(*)::int AS count FROM dharti_meta.migration')).rows[0].count,
        ).toBe(migrationFiles.length);
        await writeFile(next, 'CREATE TABLE retry_probe (id int);');
        await withLock(client, () => migrate(client, directory));
        expect(
          (await client.query('SELECT count(*)::int AS count FROM dharti_meta.migration')).rows[0].count,
        ).toBe(migrationFiles.length + 1);
      });
    } finally {
      await removeFixture(directory);
    }
  });

  it('leaves no table and no ledger row when a file commits halfway and then fails', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dharti-migrations-'));
    try {
      await copyMigrations(directory);
      await withTestDatabase(async (client) => {
        await withLock(client, () => migrate(client, directory));
        const next = `${directory}/${String(nextNumber).padStart(4, '0')}_commit_probe.sql`;
        await writeFile(next, 'CREATE TABLE commit_probe (id int);\nEND;\nSELECT missing FROM commit_probe;');
        await expect(withLock(client, () => migrate(client, directory))).rejects.toThrow(
          'transaction-control',
        );
        expect((await client.query("SELECT to_regclass('commit_probe') AS name")).rows[0].name).toBeNull();
        expect(
          (await client.query('SELECT count(*)::int AS count FROM dharti_meta.migration')).rows[0].count,
        ).toBe(migrationFiles.length);
      });
    } finally {
      await removeFixture(directory);
    }
  });

  it('rejects applied-file edits, missing migrations and late insertion of older migrations', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dharti-migrations-'));
    try {
      const original = await readFile(`${root}db/migrations/0001_initial_schema.sql`, 'utf8');
      await copyMigrations(directory);
      await withTestDatabase(async (client) => {
        await withLock(client, () => migrate(client, directory));
        await writeFile(`${directory}/0001_initial_schema.sql`, `${original}\n-- changed\n`);
        await expect(withLock(client, () => migrate(client, directory))).rejects.toThrow(
          'Applied migration changed',
        );
        await writeFile(`${directory}/0001_initial_schema.sql`, original);
        await writeFile(`${directory}/0000_earlier.sql`, 'SELECT 1;');
        await expect(withLock(client, () => migrate(client, directory))).rejects.toThrow(
          'New migration sorts before an applied migration',
        );
        await unlink(`${directory}/0000_earlier.sql`);
        await unlink(`${directory}/0001_initial_schema.sql`);
        await expect(withLock(client, () => migrate(client, directory))).rejects.toThrow(
          'An applied migration is missing',
        );
        await writeFile(`${directory}/0001_initial_schema.sql`, original);
        await writeFile(`${directory}/0001_duplicate.sql`, 'SELECT 1;');
        await expect(withLock(client, () => migrate(client, directory))).rejects.toThrow(
          'Migration numbers must be unique',
        );
      });
    } finally {
      await removeFixture(directory);
    }
  });

  it('applies issue #25 to populated legacy data and passes its 20 upgrade checks', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dharti-migrations-'));
    try {
      await copyFile(`${root}db/migrations/0001_initial_schema.sql`, `${directory}/0001_initial_schema.sql`);
      await withTestDatabase(async (client) => {
        await withLock(client, () => migrate(client, directory));
        // Only the seed check_role_upgrade.sql loads: later seeds need later migrations.
        const reference = await readFile(`${root}db/seeds/0001_reference_data.sql`, 'utf8');
        await client.query(`BEGIN; ${migrationBody(reference)}; COMMIT`);
        const upgrade = await readFile(`${root}db/checks/check_role_upgrade.sql`, 'utf8');
        const [before, after] = upgrade.split('\\ir ../migrations/0002_roles_staff_partner.sql');
        if (!before || !after) throw new Error('Role upgrade fixture is missing its migration boundary.');
        await client.query(before.replace(/^\\[^\n]*$/gm, ''));
        await withLock(client, () => migrate(client));
        const result = await client.query(after.replace(/^\\[^\n]*$/gm, ''));
        const sets = Array.isArray(result) ? result : [result];
        const checks = sets
          .flatMap((set) => set.rows)
          .filter((row) => row.result === 'PASS' || row.result === 'FAIL');
        expect(checks).toHaveLength(20);
        expect(checks.every((row) => row.result === 'PASS')).toBe(true);
      });
    } finally {
      await removeFixture(directory);
    }
  });

  it('propagates a broken database guarantee instead of reporting a false pass', async () => {
    await withTestDatabase(async (client) => {
      await withLock(client, () => migrate(client));
      await seed(client);
      const usersAfterSeed = await countUsers(client);
      await client.query('ALTER TABLE machine_schedule DROP CONSTRAINT machine_no_double_booking');
      await expect(checkConstraints(client)).rejects.toThrow('Constraint checks failed');
      expect(await countUsers(client)).toBe(usersAfterSeed);
    });
  });

  it('runs a confirmed reset twice without duplicating reference data', async () => {
    await withTestDatabase(async (client, url) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const result = spawnSync(
          process.execPath,
          ['db/scripts/cli.mjs', 'reset', '--confirm', url.pathname.slice(1)],
          {
            cwd: root,
            env: { ...process.env, DATABASE_URL: url.href },
            encoding: 'utf8',
          },
        );
        expect(result.status, result.stderr).toBe(0);
        expect(result.stdout).toMatch(/Constraint checks: (\d+)\/\1 passing/);
      }
      expect((await client.query('SELECT count(*)::int AS count FROM district')).rows[0].count).toBe(3);
      await withLock(client, () => reset(client));
      expect((await client.query('SELECT count(*)::int AS count FROM district')).rows[0].count).toBe(3);
    });
  });

  it('generates the committed shared types reproducibly from the live schema', async () => {
    await withTestDatabase(async (client, url) => {
      await withLock(client, () => migrate(client));
      const result = spawnSync(process.execPath, ['db/scripts/cli.mjs', 'types', '--verify'], {
        cwd: root,
        env: { ...process.env, DATABASE_URL: url.href },
        encoding: 'utf8',
      });
      expect(result.status, result.stderr || result.stdout).toBe(0);
      const types = await readFile(`${root}packages/db-types/src/database-types.ts`, 'utf8');
      expect(types).not.toContain('dhartiMeta');
    });
  });

  it('creates a missing development database with the one-command reset', async () => {
    await withTestDatabase(async (client, url) => {
      const name = `${url.pathname.slice(1)}_fresh`;
      const fresh = new URL(url);
      fresh.pathname = `/${name}`;
      try {
        const result = spawnSync(process.execPath, ['db/scripts/cli.mjs', 'reset', '--confirm', name], {
          cwd: root,
          env: { ...process.env, DATABASE_URL: fresh.href },
          encoding: 'utf8',
        });
        expect(result.status, result.stderr).toBe(0);
        expect(result.stdout).toMatch(/Constraint checks: (\d+)\/\1 passing/);
      } finally {
        await client.query(`DROP DATABASE IF EXISTS "${name}"`);
      }
    });
  });
});
