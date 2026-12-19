// Database commands: migrate, seed, reset, check. Usage: node scripts/db.mjs <command>
// Runs plain SQL files with psql, so what the team runs is what the database sees.

import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const url = process.env.DATABASE_URL ?? 'postgres://localhost:5432/agri_rental';
const sqlFiles = (dir) =>
  readdirSync(join(root, dir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort().map((f) => join(root, dir, f));

function psql(args, input) {
  return execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', url, ...args], { encoding: 'utf8', input, env: { ...process.env, PGOPTIONS: '-c client_min_messages=warning' } });
}


function applied(table) {
  return new Set(psql(['-At', '-c', `SELECT file FROM ${table}`]).split('\n').filter(Boolean));
}

function run(dir, table) {
  psql(['-c', `CREATE TABLE IF NOT EXISTS ${table} (file text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`]);
  const done = applied(table);
  let count = 0;
  for (const file of sqlFiles(dir)) {
    const name = file.split('/').pop();
    if (done.has(name)) continue;
    psql(['-f', file]);
    psql(['-c', `INSERT INTO ${table} (file) VALUES ('${name}')`]);
    process.stdout.write(`applied ${dir}/${name}\n`);
    count += 1;
  }
  if (count === 0) process.stdout.write(`${dir}: nothing to apply\n`);
}

function resetDatabase() {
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
    // The check script rolls back, so it is safe on a seeded database.
    process.stdout.write(psql(['-f', join(root, 'db/checks/check_constraints.sql')]));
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
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}
