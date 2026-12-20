// All SQL for staff and operator sign-ups (migration 0015). A request holds the hashed password and nothing grants
// access until the owner approves: only then is the app_user row created, in the same transaction as the decision
// and its audit row.

import { sql, type Kysely } from 'kysely';
import type { SignupRequestItem, SignupRole, SignupStatus } from '@dharti/shared';
import { withTransaction, type Database } from '../../lib/db.ts';

type Row = Record<string, unknown>;

/** Waiting requests are capped, so a flood of sign-ups cannot bury the owner's list. */
export const MAX_PENDING_REQUESTS = 200;

export interface NewSignup {
  fullName: string;
  phone: string;
  role: SignupRole;
  passwordHash: string;
}

/** `ignored` means the phone already has an account or a waiting request: nothing is saved and nothing is said. */
export type CreateResult = { outcome: 'created' | 'ignored' | 'full' };
export type DecideResult =
  { outcome: 'done' } | { outcome: 'not_found' } | { outcome: 'reviewed' } | { outcome: 'needs_wage' };

export interface SignupsStore {
  create(signup: NewSignup): Promise<CreateResult>;
  list(status: SignupStatus | undefined, limit: number, offset: number): Promise<SignupRequestItem[]>;
  count(status: SignupStatus | undefined): Promise<number>;
  find(id: number): Promise<SignupRequestItem | undefined>;
  /** Creates the account and marks the request approved. An operator needs an hourly wage. */
  approve(id: number, reviewerId: number, hourlyWage: string | null): Promise<DecideResult>;
  reject(id: number, reviewerId: number, reason: string): Promise<DecideResult>;
}

const text = (value: unknown) => (value === null || value === undefined ? null : String(value));

const SELECT = sql`
  SELECT r.id, r.full_name, r.phone, r.role, r.status, r.hourly_wage, r.reject_reason, r.created_at,
         r.reviewed_at, reviewer.full_name AS reviewer
  FROM signup_request r
  LEFT JOIN app_user reviewer ON reviewer.id = r.reviewed_by`;

const toItem = (row: Row): SignupRequestItem => ({
  id: Number(row.id),
  fullName: String(row.full_name),
  phone: String(row.phone),
  role: row.role as SignupRole,
  status: row.status as SignupStatus,
  hourlyWage: text(row.hourly_wage),
  rejectReason: text(row.reject_reason),
  reviewedBy: text(row.reviewer),
  reviewedAt: row.reviewed_at === null ? null : new Date(row.reviewed_at as string).toISOString(),
  createdAt: new Date(row.created_at as string).toISOString(),
});

const audit = (actorId: number, action: string, id: number, details: object) =>
  sql`INSERT INTO audit_log (actor_id, action, entity, entity_id, details)
      VALUES (${actorId}, ${action}, 'signup_request', ${id}, ${JSON.stringify(details)}::jsonb)`;

export function createSignupsStore(db: Kysely<Database>): SignupsStore {
  /** Locks a request for a decision. */
  async function lock(trx: Kysely<Database>, id: number) {
    const { rows } = await sql<{
      status: SignupStatus;
      role: SignupRole;
      full_name: string;
      phone: string;
      password_hash: string;
    }>`
      SELECT status, role, full_name, phone, password_hash FROM signup_request WHERE id = ${id} FOR UPDATE`.execute(
      trx,
    );
    return rows[0];
  }

  return {
    async create(signup) {
      return withTransaction(db, async (trx) => {
        // One statement at a time under a lock, so two sign-ups cannot both slip past the cap.
        await sql`SELECT pg_advisory_xact_lock(hashtext('signup_request'))`.execute(trx);
        const { rows: waiting } = await sql<{ total: number }>`
          SELECT count(*)::int AS total FROM signup_request WHERE status = 'pending'`.execute(trx);
        if (waiting[0]!.total >= MAX_PENDING_REQUESTS) return { outcome: 'full' } as const;
        const { rows } = await sql<{ id: number }>`
          INSERT INTO signup_request (full_name, phone, role, password_hash)
          SELECT ${signup.fullName}, ${signup.phone}, ${signup.role}::user_role, ${signup.passwordHash}
          WHERE NOT EXISTS (SELECT 1 FROM app_user WHERE phone = ${signup.phone})
          ON CONFLICT (phone) WHERE status = 'pending' DO NOTHING
          RETURNING id`.execute(trx);
        return { outcome: rows.length > 0 ? 'created' : 'ignored' } as const;
      });
    },

    async list(status, limit, offset) {
      // The owner works through waiting requests oldest first; a decided list shows the newest first.
      const order = status === 'pending' ? sql`r.id` : sql`r.id DESC`;
      const where = status ? sql`WHERE r.status = ${status}::signup_status` : sql``;
      const { rows } =
        await sql<Row>`${SELECT} ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`.execute(db);
      return rows.map(toItem);
    },

    async count(status) {
      const where = status ? sql`WHERE status = ${status}::signup_status` : sql``;
      const { rows } = await sql<{ total: number }>`
        SELECT count(*)::int AS total FROM signup_request ${where}`.execute(db);
      return rows[0]!.total;
    },

    async find(id) {
      const { rows } = await sql<Row>`${SELECT} WHERE r.id = ${id}`.execute(db);
      return rows[0] ? toItem(rows[0]) : undefined;
    },

    approve(id, reviewerId, hourlyWage) {
      return withTransaction(db, async (trx) => {
        const request = await lock(trx, id);
        if (!request) return { outcome: 'not_found' } as const;
        if (request.status !== 'pending') return { outcome: 'reviewed' } as const;
        if (request.role === 'operator' && hourlyWage === null) return { outcome: 'needs_wage' } as const;
        const wage = request.role === 'operator' ? hourlyWage : null;
        const { rows } = await sql<{ id: number }>`
          INSERT INTO app_user (full_name, phone, role, password_hash, hourly_wage)
          VALUES (${request.full_name}, ${request.phone}, ${request.role}::user_role, ${request.password_hash}, ${wage})
          RETURNING id`.execute(trx);
        const userId = Number(rows[0]!.id);
        await sql`UPDATE signup_request
                  SET status = 'approved', reviewed_by = ${reviewerId}, reviewed_at = now(),
                      hourly_wage = ${wage}, user_id = ${userId}
                  WHERE id = ${id}`.execute(trx);
        await audit(reviewerId, 'signup_request.approve', id, { role: request.role, userId }).execute(trx);
        return { outcome: 'done' } as const;
      });
    },

    reject(id, reviewerId, reason) {
      return withTransaction(db, async (trx) => {
        const request = await lock(trx, id);
        if (!request) return { outcome: 'not_found' } as const;
        if (request.status !== 'pending') return { outcome: 'reviewed' } as const;
        await sql`UPDATE signup_request
                  SET status = 'rejected', reject_reason = ${reason}, reviewed_by = ${reviewerId}, reviewed_at = now()
                  WHERE id = ${id}`.execute(trx);
        await audit(reviewerId, 'signup_request.reject', id, { reason }).execute(trx);
        return { outcome: 'done' } as const;
      });
    },
  };
}
