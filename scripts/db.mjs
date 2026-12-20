// Database commands: migrate, seed, reset, check. Usage: node scripts/db.mjs <command>
// Runs plain SQL files with psql, so what the team runs is what the database sees.

import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// fileURLToPath, not .pathname: on Windows that gives "/D:/..." and keeps a space in a folder name as %20.
const root = fileURLToPath(new URL('..', import.meta.url));
const url = process.env.DATABASE_URL ?? 'postgres://localhost:5432/agri_rental';
const sqlFiles = (dir) =>
  readdirSync(join(root, dir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort().map((f) => join(root, dir, f));

// Connection details go to psql through PG* environment variables, never on the command line,
// so a password cannot show up in the process list or in an error message.
// Query parameters that libpq understands. Any other parameter stops the run rather than being
// dropped, because dropping sslmode=require would quietly connect without TLS.
const PARAMETER_TO_ENV = {
  sslmode: 'PGSSLMODE',
  sslrootcert: 'PGSSLROOTCERT',
  sslcert: 'PGSSLCERT',
  sslkey: 'PGSSLKEY',
  channel_binding: 'PGCHANNELBINDING',
  connect_timeout: 'PGCONNECT_TIMEOUT',
  application_name: 'PGAPPNAME',
};

function connectionEnv() {
  const u = new URL(url);
  const extra = {};
  for (const [key, value] of u.searchParams) {
    if (!(key in PARAMETER_TO_ENV)) throw new Error(`Unsupported DATABASE_URL parameter "${key}"`);
    extra[PARAMETER_TO_ENV[key]] = value;
  }
  return {
    ...process.env,
    PGHOST: u.hostname,
    PGPORT: u.port || '5432',
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
    ...(u.username ? { PGUSER: decodeURIComponent(u.username) } : {}),
    ...(u.password ? { PGPASSWORD: decodeURIComponent(u.password) } : {}),
    ...extra,
    PGOPTIONS: '-c client_min_messages=warning',
    // The SQL files are UTF-8 (Hindi names). On Windows psql would otherwise read them in the system code page.
    PGCLIENTENCODING: 'UTF8',
  };
}

function psql(args, input) {
  return execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args], {
    encoding: 'utf8',
    input,
    env: connectionEnv(),
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function applied(table) {
  // psql ends its lines with \r\n on Windows.
  return new Set(psql(['-At', '-c', `SELECT file FROM ${table}`]).split(/\r?\n/).filter(Boolean));
}

function run(dir, table) {
  psql(['-c', `CREATE TABLE IF NOT EXISTS ${table} (file text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`]);
  const done = applied(table);
  let count = 0;
  for (const file of sqlFiles(dir)) {
    const name = basename(file);
    if (done.has(name)) continue;
    psql(['-f', file]);
    psql(['-c', `INSERT INTO ${table} (file) VALUES ('${name}')`]);
    process.stdout.write(`applied ${dir}/${name}\n`);
    count += 1;
  }
  if (count === 0) process.stdout.write(`${dir}: nothing to apply\n`);
}

// db:reset drops the whole public schema, so it only runs against a local database unless told otherwise.
function assertSafeToReset() {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  const local = ['localhost', '127.0.0.1', '::1', ''].includes(host);
  if (!local && process.env.ALLOW_REMOTE_RESET !== '1') {
    throw new Error(
      `Refusing to reset "${host}": db:reset drops every table. It only runs on localhost. ` +
        'To reset a remote database on purpose, run again with ALLOW_REMOTE_RESET=1.',
    );
  }
}

function resetDatabase() {
  assertSafeToReset();
  psql(['-c', 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;']);
}

const commands = {
  migrate: () => run('db/migrations', 'schema_migration'),
  seed: () => run('db/seeds', 'seed_applied'),
  reset: () => {
    resetDatabase();
    commands.migrate();
    commands.seed();
  },
  check: () => {
    // The check script rolls back, so it is safe on a seeded database. It reports a broken rule as a
    // FAIL row and still ends normally, so the exit code is decided here from the rows.
    const output = psql(['-f', join(root, 'db/checks/check_constraints.sql')]);
    process.stdout.write(output);
    const rows = output.split('\n');
    const passed = rows.filter((line) => /^ PASS /.test(line)).length;
    const failed = rows.filter((line) => /^ FAIL /.test(line)).length;
    if (failed > 0 || passed === 0) {
      process.stderr.write(`db:check failed: ${passed} passed, ${failed} failed\n`);
      process.exit(1);
    }
  },
};

const name = process.argv[2];
if (!commands[name]) {
  process.stderr.write(`Usage: node scripts/db.mjs <${Object.keys(commands).join('|')}>\n`);
  process.exit(1);
}
try {
  commands[name]();
} catch (error) {
  // Print only psql's own message, never the command line.
  process.stderr.write(`${String(error.stderr || error.message || 'Database command failed').trim()}\n`);
  process.exit(1);
}
