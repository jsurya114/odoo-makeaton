// Generates docs/data-dictionary.md from the live database schema, so the document cannot drift from the SQL.
// Usage: PGDATABASE=agri_rental npm run docs:dictionary
// Connection settings come from the standard PG* environment variables.

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const OUT = new URL('../docs/data-dictionary.md', import.meta.url);

// Hand-written part: which business area each table belongs to and what it is for.
// The generator stops if a table or view is missing here, so new tables cannot go undocumented.
const AREAS = [
  [
    'People and places',
    'Who the business works with and where.',
    {
      app_user:
        'Staff and operators who sign in. `role` decides what they may do; operators also carry an hourly wage and a PIN.',
      farmer_account:
        "A farmer's own sign-in to the portal: joins one login to one farmer, so a farmer sees only their own records.",
      district:
        'A district, with the number of acres in one local bigha, because the bigha differs by district.',
      village: 'A village the business serves, with coordinates used to estimate travel time.',
      farmer_group: 'A group of farmers booked together, usually through a sarpanch, with its leader.',
      farmer:
        'A customer. Identified by mobile number; carries language, village, optional group and the khata (credit) limit.',
      field:
        'A plot belonging to one farmer. Area is stored once in acres, with the unit and quantity the farmer originally gave.',
    },
  ],
  [
    'Requests, bookings and seasons',
    'From the first call to a confirmed booking.',
    {
      season: 'A farming season (for example Kharif 2026). Seasons never overlap.',
      booking_request:
        'A raw request as it arrived: call, missed call, WhatsApp voice note, walk-in or group. Keeps its original time and source.',
      booking:
        "A farmer's confirmed place in the queue for one service, with the rate quoted at booking time and any queue override.",
    },
  ],
  [
    'Fleet, services and rates',
    'What can be rented and for how much.',
    {
      machine_type: 'A kind of machine. Says whether it has an engine and how often it must be serviced.',
      machine:
        'One physical machine with its engine-hour meter, the reading at its last service and, if set, its own service interval.',
      rental_service:
        'Something a farmer can rent: its billing unit (hour, acre, day), whether it needs an operator, any deposit and, for per-acre services, engine hours per acre.',
      service_requirement:
        'Which machine types a service ties up, for example Tractor + Rotavator needs one tractor and one rotavator.',
      rate_card:
        'A rate for a service over a date range, optionally for one farmer group. No group means the standard rate.',
    },
  ],
  [
    'Scheduling',
    'The calendars that stop double booking.',
    {
      machine_schedule:
        'The machine calendar. Jobs, services and breakdowns share it, so a broken machine cannot be booked. A job block starts at departure and includes the drive.',
      operator_schedule:
        'The operator calendar for jobs and leave, so an operator on leave cannot be booked.',
    },
  ],
  [
    'Field work',
    'What happened in the field.',
    {
      job_card:
        "The operator's record of one job: start and end meter readings, stuck time, area covered, finished-field photo and the farmer's confirmation. Billing is calculated from it.",
      fuel_log: 'A diesel fill for a machine, optionally tied to a job.',
      job_card_photo:
        'One photo of the finished field for a job card (up to 10 per card), with who took it and when. The first one is also kept on the job card as its evidence.',
      field_cash:
        'Cash an operator took from a farmer on site, recorded against the job card. Open until an office user marks it handed over.',
    },
  ],
  [
    'Tools',
    'Small tools that leave with the farmer.',
    {
      tool: 'One tool that can be checked out, such as a sprayer or a pump.',
      tool_checkout:
        'One loan of a tool: condition out and back, due date, the deposit and how it was paid, the late and damage charges, and how the refund was handed back. A tool has at most one open checkout.',
      tool_inspection:
        'One checklist item seen when a tool went out or came back: fine, or what was wrong with it.',
    },
  ],
  [
    'Maintenance and parts',
    'Keeping machines running.',
    {
      maintenance_event:
        'A service, repair or breakdown on a machine, with the engine hours at the time and the cost of labour.',
      spare_part: 'A spare part with its reorder level.',
      spare_part_movement:
        'Stock in (purchase), stock out (used on a repair) or a correction. Stock on hand is calculated from these.',
    },
  ],
  [
    'Billing and payments',
    'What is owed and what has been paid.',
    {
      invoice: 'A bill for one farmer. Can be voided, with a reason.',
      invoice_line: 'One charge on an invoice, from a job card or a tool checkout, or entered by hand.',
      payment_claim:
        'A UPI payment a farmer reported. Waits until the office accepts it, which adds a payment, or rejects it with a reason.',
      payment: 'Money received from a farmer by cash, UPI or bank transfer. UPI needs a reference.',
    },
  ],
  [
    'Money out',
    'Costs and obligations of the business.',
    {
      expense: 'A business expense by category, optionally against a machine.',
      machine_loan: 'A loan taken to buy a machine, with its monthly instalment.',
      subsidy_claim: 'A government subsidy claim and its status.',
      operator_payout: 'What an operator was paid for a date range. Ranges for one operator never overlap.',
    },
  ],
  [
    'Partners',
    'Machine owners who lend their equipment through us (migration 0010).',
    {
      partner: 'A user with the partner role, with their village and UPI id for payouts.',
      partner_equipment:
        'Equipment a partner listed, waiting for the owner or staff to approve or reject it. Approved units become machines.',
      partner_payout: 'Money paid to a partner. UPI and bank transfers need a reference.',
    },
  ],
  [
    'Sign-up requests',
    'Staff and operators who asked for an account (migration 0015).',
    {
      signup_request:
        'A request for a staff or operator account. No login exists until the owner approves it; an operator needs an hourly wage.',
    },
  ],
  [
    'Sign-in sessions',
    'One row for each sign-in, so a refresh token can be rotated and taken back (migration 0018).',
    {
      login_session:
        'A signed-in browser. Keeps a SHA-256 of the refresh token id that may be used next; reuse of an older id, or logging out, ends it.',
    },
  ],
  [
    'Messages and system',
    'Notifications, history and sharing.',
    {
      message_template: 'Message wording by code and language (Hindi and English).',
      notification_outbox:
        'Messages waiting to be sent or already sent. Replaces SMS and WhatsApp providers: staff send from here.',
      audit_log:
        'Who changed what and when. Refers to the record by entity name and id, without a foreign key.',
      report_share: 'A shareable link to a report.',
    },
  ],
];

const VIEWS = {
  booking_queue: 'Queue position per service: priority first, then the time the farmer first asked.',
  dues_by_village: 'Farmers who owe money, summed by village.',
  farmer_balance: 'Billed total minus payments for each farmer. Voided invoices are ignored.',
  job_card_billable:
    "The quantity and amount to bill for each confirmed job. Stuck time is taken off hourly jobs; the amount is never below the booking's minimum charge.",
  machine_diesel_check: 'Weekly diesel per machine against meter hours, to spot unusual consumption.',
  machine_profit: 'Income, running costs, profit and meter hours for each machine.',
  machine_service_budget:
    'Engine hours left before service for each engine machine, counting hours already booked (migration 0003).',
  machine_service_due: 'Which machines are due or overdue for service by engine hours.',
  operator_hours: 'Meter and clock hours per operator per day.',
  partner_wallet: 'Per partner: what their machines earned, what was paid out, and the balance.',
  partner_wallet_line:
    'Each valid bill line on a partner machine: split evenly between the machines on the job, times the partner share.',
  operator_job:
    "One row per job on an operator's calendar, with farmer, field, machine and job card state, for the phone screen.",
  spare_part_stock: 'Stock on hand for each part and whether it is below its reorder level.',
  tool_checkout_settlement:
    'Late days, late fee, damage charge, deposit refund and any shortfall for each tool loan.',
};

function query(sql) {
  const out = execFileSync(
    'psql',
    ['-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', `SELECT coalesce(json_agg(t), '[]') FROM (${sql}) t`],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  return JSON.parse(out);
}

const views = new Set(
  query(`SELECT table_name AS n FROM information_schema.views WHERE table_schema = 'public'`).map((v) => v.n),
);
const columns = query(`
  SELECT c.relname AS rel, a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type,
         a.attnotnull AS notnull, pg_get_expr(d.adbin, d.adrelid) AS dflt, a.attidentity AS identity,
         t.typtype = 'e' AS is_enum, t.typname AS typname
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid AND c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'v')
  JOIN pg_type t ON t.oid = a.atttypid
  LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
  WHERE a.attnum > 0 AND NOT a.attisdropped ORDER BY c.relname, a.attnum`);
const constraints = query(`
  SELECT c.relname AS rel, k.conname AS name, k.contype AS kind, pg_get_constraintdef(k.oid) AS def,
         (SELECT array_agg(a.attname ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey)) AS cols,
         f.relname AS ref_table,
         (SELECT array_agg(a.attname ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid = k.confrelid AND a.attnum = ANY (k.confkey)) AS ref_cols
  FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid LEFT JOIN pg_class f ON f.oid = k.confrelid
  WHERE c.relnamespace = 'public'::regnamespace ORDER BY c.relname, k.contype, k.conname`);
const indexes = query(`
  SELECT t.relname AS rel, i.relname AS name, pg_get_indexdef(i.oid) AS def
  FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_class t ON t.oid = x.indrelid
  WHERE t.relnamespace = 'public'::regnamespace AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid = x.indexrelid)
  ORDER BY t.relname, i.relname`);
const enums = query(`
  SELECT t.typname AS name, array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels
  FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid WHERE t.typnamespace = 'public'::regnamespace GROUP BY t.typname ORDER BY t.typname`);
const functions = query(`
  SELECT p.proname AS name, pg_get_function_identity_arguments(p.oid) AS args, pg_get_function_result(p.oid) AS result
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace ORDER BY p.proname`);
const triggers = query(`
  SELECT c.relname AS rel, t.tgname AS name, pg_get_triggerdef(t.oid) AS def
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE NOT t.tgisinternal AND c.relnamespace = 'public'::regnamespace ORDER BY c.relname, t.tgname`);

// The migration and seed trackers are tooling tables, not part of the business data model.
const TOOLING = new Set(['schema_migration', 'seed_applied']);
const tables = new Set(columns.map((c) => c.rel).filter((r) => !views.has(r) && !TOOLING.has(r)));
const documented = new Set(AREAS.flatMap(([, , t]) => Object.keys(t)));
for (const t of tables)
  if (!documented.has(t))
    throw new Error(`Table "${t}" has no description in scripts/gen-data-dictionary.mjs`);
for (const v of views)
  if (!(v in VIEWS)) throw new Error(`View "${v}" has no description in scripts/gen-data-dictionary.mjs`);
for (const t of documented) if (!tables.has(t)) throw new Error(`"${t}" is described but does not exist`);

const esc = (s) => String(s).replace(/\|/g, '\\|');
const code = (s) => '`' + esc(s) + '`';
const anchor = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const KIND = { u: 'Unique', f: 'Foreign key', c: 'Check', x: 'Exclusion' };
const enumByName = new Map(enums.map((e) => [e.name, e.labels]));

function columnNotes(rel, col) {
  const notes = [];
  for (const k of constraints.filter((k) => k.rel === rel)) {
    if (k.kind === 'p' && k.cols.includes(col.name)) notes.push(k.cols.length > 1 ? 'PK (part)' : 'PK');
    if (k.kind === 'u' && k.cols.length === 1 && k.cols[0] === col.name) notes.push('Unique');
    if (k.kind === 'f' && k.cols.length === 1 && k.cols[0] === col.name)
      notes.push(`FK → ${k.ref_table}.${k.ref_cols[0]}`);
    if (k.kind === 'f' && k.cols.length > 1 && k.cols.includes(col.name))
      notes.push(`FK (composite) → ${k.ref_table}`);
  }
  if (col.is_enum) notes.push(`One of: ${enumByName.get(col.typname)?.join(', ')}`);
  return notes;
}

function renderDefault(col) {
  if (col.identity === 'a') return 'generated always';
  if (col.identity === 'd') return 'generated';
  return col.dflt ? col.dflt.replace(/::[a-z_ ]+(\[\])?/g, '') : '';
}

const lines = [];
lines.push('# Data dictionary', '');
lines.push('| Field | Value |', '|---|---|');
lines.push('| Version | 1.0 |', '| Owner | Database owner (Jasil M) |');
lines.push('| Generated from | Migrations `0001` to `0012` |');
lines.push('| Source of truth | [`db/migrations/`](../db/migrations) |');
lines.push(
  '| Related documents | [Data model and ER diagram](data-model.md) · [Naming conventions](naming-conventions.md) · [Engineering standards §9](engineering-standards.md#9-database) |',
  '',
);
lines.push(
  'This document lists every table, column, rule and index in the database. It is **generated** from the live schema by [`scripts/gen-data-dictionary.mjs`](../scripts/gen-data-dictionary.mjs), so it cannot disagree with the SQL. The one-line purpose of each table is written by hand in that script. Do not edit this file directly: change the migration, then run `npm run docs:dictionary` against a migrated database.',
  '',
);
lines.push('## How to read this document', '');
lines.push('| Term | Meaning |', '|---|---|');
lines.push('| **Null** | `NOT NULL` means a value is always required |');
lines.push('| **Default** | The value used when none is given |');
lines.push(
  '| **Notes** | Primary key (PK), unique, foreign key (FK) and the allowed values of an enumerated type |',
);
lines.push(
  '| **Rules** | Constraints the database enforces. A violation is refused, and the API turns it into a friendly message ([engineering standards §6](engineering-standards.md#6-backend-and-api)) |',
);
lines.push('| Time columns | `timestamptz`, stored in UTC and shown in India Standard Time |');
lines.push(
  '| Money columns | `numeric`, rupees, never floating point; the API sends them as decimal strings |',
);
lines.push("| Meter columns | `numeric(9,1)` engine hours as read from the machine's hour meter |", '');

lines.push('## Contents', '');
lines.push(
  `- [Summary](#summary): ${tables.size} tables, ${views.size} views, ${enums.length} enumerated types`,
);
for (const [area] of AREAS) lines.push(`- [${area}](#${anchor(area)})`);
lines.push('- [Views](#views)', '- [Enumerated types](#enumerated-types)', '- [Functions](#functions)', '');

lines.push('## Summary', '');
lines.push('| Area | Tables |', '|---|---|');
for (const [area, , t] of AREAS)
  lines.push(
    `| ${area} | ${Object.keys(t)
      .map((n) => `[${n}](#${anchor(n)})`)
      .join(', ')} |`,
  );
lines.push('');

for (const [area, intro, descriptions] of AREAS) {
  lines.push(`## ${area}`, '', intro, '');
  for (const [rel, purpose] of Object.entries(descriptions)) {
    lines.push(`### ${rel}`, '', purpose, '');
    lines.push('| Column | Type | Null | Default | Notes |', '|---|---|---|---|---|');
    for (const col of columns.filter((c) => c.rel === rel)) {
      const d = renderDefault(col);
      lines.push(
        `| ${code(col.name)} | ${code(col.type)} | ${col.notnull ? 'NOT NULL' : 'null'} | ${d ? code(d) : ''} | ${esc(columnNotes(rel, col).join('; '))} |`,
      );
    }
    lines.push('');
    const rules = constraints.filter(
      (k) =>
        k.rel === rel &&
        ['c', 'u', 'x', 'f'].includes(k.kind) &&
        !(['f', 'u'].includes(k.kind) && k.cols.length === 1),
    );
    if (rules.length) {
      lines.push('**Rules**', '', '| Name | Kind | Definition |', '|---|---|---|');
      for (const k of rules)
        lines.push(`| ${code(k.name)} | ${KIND[k.kind]} | ${code(k.def.replace(/\s+/g, ' '))} |`);
      lines.push('');
    }
    const idx = indexes.filter((i) => i.rel === rel);
    if (idx.length) {
      lines.push('**Indexes**', '', '| Name | Definition |', '|---|---|');
      for (const i of idx)
        lines.push(
          `| ${code(i.name)} | ${code(i.def.replace(/^CREATE (UNIQUE )?INDEX \S+ ON public\.\S+ /, (_m, u) => (u ? 'UNIQUE ' : '')))} |`,
        );
      lines.push('');
    }
    const trg = triggers.filter((t) => t.rel === rel);
    if (trg.length) {
      lines.push('**Triggers**', '', '| Name | Fires |', '|---|---|');
      for (const t of trg)
        lines.push(
          `| ${code(t.name)} | ${code(
            t.def
              .replace(/^CREATE (CONSTRAINT )?TRIGGER \S+ /, '')
              .replace(/ ON public\./, ' ON ')
              .replace(/\s+/g, ' '),
          )} |`,
        );
      lines.push('');
    }
  }
}

lines.push(
  '## Views',
  '',
  'Views calculate values from the tables, so balances, stock and profit are never stored twice.',
  '',
);
lines.push('| View | Purpose | Columns |', '|---|---|---|');
for (const v of [...views].sort()) {
  const cols = columns.filter((c) => c.rel === v).map((c) => c.name);
  lines.push(`| ${code(v)} | ${esc(VIEWS[v])} | ${cols.map((c) => code(c)).join(', ')} |`);
}
lines.push('');

lines.push(
  '## Enumerated types',
  '',
  'A column of an enumerated type accepts only the listed values. The same values are mirrored in `packages/shared/src/enums.ts`.',
  '',
);
lines.push('| Type | Values |', '|---|---|');
for (const e of enums) lines.push(`| ${code(e.name)} | ${e.labels.map((l) => code(l)).join(', ')} |`);
lines.push('');

lines.push(
  '## Functions',
  '',
  'Rules that a plain constraint cannot express live in functions and triggers, so no application code can bypass them. Triggers are listed under the table they guard.',
  '',
);
lines.push('| Function | Arguments | Returns |', '|---|---|---|');
for (const f of functions)
  lines.push(`| ${code(f.name)} | ${f.args ? code(f.args) : ''} | ${code(f.result)} |`);
lines.push('');

writeFileSync(OUT, lines.join('\n'));
process.stdout.write(
  `Wrote docs/data-dictionary.md (${tables.size} tables, ${views.size} views, ${enums.length} enums)\n`,
);
