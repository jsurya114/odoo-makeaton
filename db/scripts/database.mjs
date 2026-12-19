// SQL tooling for issue #2: ordered, atomic migrations and rollback-only checks.
// Bookkeeping is kept outside public so generated application types stay clean.
import { createHash, randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export const root = fileURLToPath(new URL('../../', import.meta.url));
const MIGRATION_LOCK = 16439202;

/** Read a local PostgreSQL URL without exposing its credentials in diagnostics. */
export function databaseUrl(value = process.env.DATABASE_URL) {
  if (!value) throw new Error('Set DATABASE_URL in .env; see .env.example.');
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('DATABASE_URL must be a PostgreSQL connection URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.pathname.slice(1)) {
    throw new Error('The PostgreSQL URL must name a database.');
  }
  postgresPort(url);
  // The driver lets ?host= and ?port= override the address above, so a URL could pass this
  // check and still reach another server. Local tooling needs no URL options: refuse them.
  if (url.search || url.hash) {
    throw new Error('The PostgreSQL URL must not have query options or a fragment.');
  }
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Database tooling supports local PostgreSQL only.');
  }
  return url;
}

/** Resolve a URL port explicitly; pg treats numeric zero as unset and falls back to PGPORT. */
function postgresPort(/** @type {URL} */ url) {
  const port = Number(url.port || 5432);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('The PostgreSQL URL port must be between 1 and 65535.');
  }
  return port;
}

/** The exact settings the driver uses, taken from a URL that databaseUrl accepted. */
export function connectionConfig(/** @type {URL} */ url) {
  return {
    host: url.hostname === '[::1]' ? '::1' : url.hostname,
    port: postgresPort(url),
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username) || undefined,
    password: decodeURIComponent(url.password) || undefined,
  };
}

/** Connect to the selected local database and always close the session. */
export async function withClient(
  /** @type {URL} */ url,
  /** @type {(client: pg.Client) => Promise<void>} */ run,
) {
  // Explicit settings, not a connection string, so the driver cannot pick a different server.
  const client = new pg.Client({ ...connectionConfig(url), connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    await run(client);
  } finally {
    await client.end();
  }
}

/** Serialize schema operations across processes connected to the same database. */
export async function withLock(/** @type {pg.Client} */ client, /** @type {() => Promise<void>} */ run) {
  await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK]);
  try {
    await run();
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK]);
  }
}

/** End index of the quoted text that opens at `start`; '' and "" are escaped quotes. */
function quoteEnd(/** @type {string} */ sql, /** @type {number} */ start, backslashEscapes = false) {
  const quote = sql[start];
  for (let index = start + 1; index < sql.length; index++) {
    if (backslashEscapes && sql[index] === '\\') index++;
    else if (sql[index] === quote && sql[index + 1] === quote) index++;
    else if (sql[index] === quote) return index + 1;
  }
  return sql.length;
}

/** End index of a block comment that opens at `start`; PostgreSQL lets them nest. */
function commentEnd(/** @type {string} */ sql, /** @type {number} */ start) {
  let depth = 0;
  for (let index = start; index < sql.length; index++) {
    if (sql.startsWith('/*', index)) [depth, index] = [depth + 1, index + 1];
    else if (sql.startsWith('*/', index)) [depth, index] = [depth - 1, index + 1];
    if (depth === 0) return index + 1;
  }
  return sql.length;
}

const DOLLAR_TAG = /\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/y;
const WORD_CHAR = /[A-Za-z0-9_$]/;

/**
 * Split SQL into top-level statements. Semicolons inside comments, quoted text and
 * dollar-quoted bodies (PL/pgSQL) do not end a statement. `code` is the statement with its
 * comments removed, so its first words show what kind of statement it is.
 */
export function sqlStatements(/** @type {string} */ sql) {
  /** @type {{ start: number, end: number, code: string }[]} */
  const statements = [];
  let start = 0;
  let code = '';
  let index = 0;
  while (index < sql.length) {
    const char = sql[index];
    const wordBefore = WORD_CHAR.test(sql[index - 1] ?? '');
    let next = index + 1;
    if (sql.startsWith('--', index)) {
      const lineEnd = sql.indexOf('\n', index);
      next = lineEnd < 0 ? sql.length : lineEnd;
      code += ' ';
    } else if (sql.startsWith('/*', index)) {
      next = commentEnd(sql, index);
      code += ' ';
    } else if (char === "'" || char === '"') {
      // E'...' strings also escape with a backslash: E'it\'s'.
      const escaped =
        char === "'" && /[eE]/.test(sql[index - 1] ?? '') && !WORD_CHAR.test(sql[index - 2] ?? '');
      next = quoteEnd(sql, index, escaped);
      code += sql.slice(index, next);
    } else if (char === '$' && !wordBefore && ((DOLLAR_TAG.lastIndex = index), DOLLAR_TAG.test(sql))) {
      const tag = sql.slice(index, DOLLAR_TAG.lastIndex);
      const close = sql.indexOf(tag, DOLLAR_TAG.lastIndex);
      next = close < 0 ? sql.length : close + tag.length;
      code += sql.slice(index, next);
    } else if (char === ';') {
      statements.push({ start, end: next, code: code.trim() });
      start = next;
      code = '';
    } else {
      code += char;
    }
    index = next;
  }
  if (code.trim()) statements.push({ start, end: sql.length, code: code.trim() });
  return statements;
}

// Statements that start, end or split a transaction. END and ABORT are aliases of COMMIT and
// ROLLBACK; PREPARE TRANSACTION hands the transaction to another session.
const TRANSACTION_CONTROL =
  /^(?:BEGIN|START|COMMIT|END|ROLLBACK|ABORT|SAVEPOINT|RELEASE|PREPARE\s+TRANSACTION)\b/i;

/**
 * The SQL to run inside the runner's own transaction. A file may wrap itself in one outer
 * BEGIN; ... COMMIT; pair (the existing migrations do, so they also run under psql); that pair
 * is removed. Any other transaction statement is refused: a COMMIT halfway through would make
 * the earlier changes permanent even if a later statement fails and the file is not recorded.
 */
export function migrationBody(/** @type {string} */ source) {
  const sql = source.replace(/\r\n?/g, '\n');
  const statements = sqlStatements(sql);
  const [first, last] = [statements[0], statements.at(-1)];
  let body = sql;
  if (first && last && first !== last && /^BEGIN$/i.test(first.code) && /^COMMIT$/i.test(last.code)) {
    body = sql.slice(first.end, last.start);
    statements.shift();
    statements.pop();
  }
  if (statements.some((statement) => TRANSACTION_CONTROL.test(statement.code))) {
    throw new Error(
      'Migrations must not contain transaction-control statements; the runner owns the transaction.',
    );
  }
  return body;
}

/** Apply each numbered SQL file exactly once, with its ledger row in one transaction. Caller holds the lock. */
export async function migrate(/** @type {pg.Client} */ client, directory = `${root}db/migrations`) {
  const files = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  if (!files.length || files.some((name) => !/^\d{4}_[a-z0-9_]+\.sql$/.test(name))) {
    throw new Error('Migrations must be named NNNN_short_description.sql.');
  }
  if (new Set(files.map((name) => name.slice(0, 4))).size !== files.length) {
    throw new Error('Migration numbers must be unique.');
  }
  await client.query(`CREATE SCHEMA IF NOT EXISTS dharti_meta;
    CREATE TABLE IF NOT EXISTS dharti_meta.migration (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
  const applied = await client.query('SELECT name, checksum FROM dharti_meta.migration ORDER BY name');
  const known = new Map(applied.rows.map((row) => [String(row.name), String(row.checksum)]));
  if ([...known.keys()].some((name) => !files.includes(name)))
    throw new Error('An applied migration is missing.');
  const migrations = await Promise.all(
    files.map(async (name) => {
      const source = (await readFile(`${directory}/${name}`, 'utf8')).replace(/\r\n/g, '\n');
      return { name, source, checksum: createHash('sha256').update(source).digest('hex') };
    }),
  );
  for (const { name, checksum } of migrations) {
    if (known.has(name) && known.get(name) !== checksum)
      throw new Error(`Applied migration changed: ${name}`);
    if (!known.has(name) && [...known.keys()].some((previous) => previous > name)) {
      throw new Error(`New migration sorts before an applied migration: ${name}`);
    }
  }
  for (const { name, source, checksum } of migrations) {
    if (known.has(name)) continue;
    const body = migrationBody(source);
    await client.query('BEGIN');
    try {
      await client.query(body);
      await client.query('INSERT INTO dharti_meta.migration (name, checksum) VALUES ($1, $2)', [
        name,
        checksum,
      ]);
      await client.query('COMMIT');
      process.stdout.write(`Applied ${name}\n`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
}

/** Load ordered reference SQL into a newly reset database. */
export async function seed(/** @type {pg.Client} */ client) {
  for (const name of (await readdir(`${root}db/seeds`)).filter((file) => file.endsWith('.sql')).sort()) {
    const body = migrationBody(await readFile(`${root}db/seeds/${name}`, 'utf8'));
    await client.query('BEGIN');
    try {
      await client.query(body);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
}

/** Refuse destructive resets without the exact local development database name. */
export function assertReset(/** @type {URL} */ url, /** @type {string | undefined} */ confirmation) {
  const name = decodeURIComponent(url.pathname.slice(1));
  if (process.env.NODE_ENV === 'production' || ['postgres', 'template0', 'template1'].includes(name)) {
    throw new Error('Reset is forbidden for production and PostgreSQL maintenance databases.');
  }
  if (confirmation !== name)
    throw new Error(`Reset deletes application data. Repeat with --confirm ${name}.`);
}

/** Provision the named local database when reset is used on a fresh clone. */
export async function ensureDatabase(/** @type {URL} */ url) {
  const admin = databaseUrl(process.env.DB_ADMIN_URL || url.href);
  const [adminServer, appServer] = [connectionConfig(admin), connectionConfig(url)];
  if (adminServer.host !== appServer.host || adminServer.port !== appServer.port) {
    throw new Error('DB_ADMIN_URL and DATABASE_URL must target the same local server.');
  }
  admin.pathname = '/postgres';
  const name = decodeURIComponent(url.pathname.slice(1));
  await withClient(admin, async (client) => {
    const found = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (!found.rowCount) await client.query(`CREATE DATABASE "${name.replaceAll('"', '""')}"`);
  });
}

/** Reset public and migration bookkeeping; caller holds the lock and has confirmed the target. */
export async function reset(/** @type {pg.Client} */ client) {
  await client.query(
    'DROP SCHEMA public CASCADE; DROP SCHEMA IF EXISTS dharti_meta CASCADE; CREATE SCHEMA public',
  );
  await migrate(client);
  await seed(client);
}

/** Execute the existing SQL checks and propagate failed assertions to npm. */
export async function checkConstraints(/** @type {pg.Client} */ client) {
  const source = await readFile(`${root}db/checks/check_constraints.sql`, 'utf8');
  // psql display commands have no SQL meaning; preserve every database statement.
  const sql = source.replace(/^\\[^\n]*$/gm, '');
  try {
    const results = await client.query(sql);
    const sets = Array.isArray(results) ? results : [results];
    const checks = sets
      .flatMap((result) => result.rows)
      .filter((row) => row.result === 'PASS' || row.result === 'FAIL');
    if (!checks.length || checks.some((row) => row.result !== 'PASS'))
      throw new Error('Constraint checks failed.');
    process.stdout.write(`Constraint checks: ${checks.length}/${checks.length} passing\n`);
    return checks.length;
  } finally {
    // A failing assertion aborts the script before its final ROLLBACK.
    await client.query('ROLLBACK');
  }
}

/** Create and clean up an isolated database; never drop an existing application database. */
export async function withTestDatabase(/** @type {(client: pg.Client, url: URL) => Promise<void>} */ run) {
  const admin = databaseUrl(process.env.DB_ADMIN_URL || process.env.DATABASE_URL);
  admin.pathname = '/postgres';
  const name = `dharti_test_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(admin);
  url.pathname = `/${name}`;
  await withClient(admin, async (client) => {
    await client.query(`CREATE DATABASE "${name}"`);
    try {
      await withClient(url, (testClient) => run(testClient, url));
    } finally {
      await client.query(`DROP DATABASE "${name}"`);
    }
  });
}
