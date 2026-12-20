// All SQL for the owner's read-only share links (report_share, PS-30). Making and revoking a link are written to the
// audit log in the same transaction, so the log never misses one.

import { sql, type Kysely } from 'kysely';
import type { ReportShare, SharedReport, SharedReportInfo } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { withTransaction } from '../../lib/db.ts';

export interface SharesStore {
  create(report: SharedReport, days: number, userId: number): Promise<ReportShare>;
  /** Links that still work, the newest first. */
  listActive(limit: number, offset: number): Promise<ReportShare[]>;
  countActive(): Promise<number>;
  /** Removes a link so it stops working at once. Returns false when there was no such link. */
  revoke(token: string, userId: number): Promise<boolean>;
  /** The report behind a link, or undefined when the link is unknown, revoked or expired. */
  findActive(token: string): Promise<SharedReportInfo | undefined>;
}

const COLUMNS = sql`token::text AS token, report, created_at, expires_at`;

const toShare = (row: Record<string, unknown>): ReportShare => ({
  token: String(row.token),
  report: row.report as SharedReport,
  createdAt: new Date(row.created_at as string).toISOString(),
  expiresAt: new Date(row.expires_at as string).toISOString(),
});

const audit = (action: string, token: string, userId: number, report: string) =>
  sql`INSERT INTO audit_log (actor_id, action, entity, details)
      VALUES (${userId}, ${action}, 'report_share', ${JSON.stringify({ token, report })}::jsonb)`;

export function createSharesStore(db: Kysely<Database>): SharesStore {
  return {
    create(report, days, userId) {
      return withTransaction(db, async (trx) => {
        const { rows } = await sql<Record<string, unknown>>`
          INSERT INTO report_share (report, created_by, expires_at)
          VALUES (${report}, ${userId}, now() + make_interval(days => ${days}))
          RETURNING ${COLUMNS}`.execute(trx);
        const share = toShare(rows[0]!);
        await audit('report_share.create', share.token, userId, report).execute(trx);
        return share;
      });
    },

    async listActive(limit, offset) {
      const { rows } = await sql<Record<string, unknown>>`
        SELECT ${COLUMNS} FROM report_share WHERE expires_at > now()
        ORDER BY created_at DESC, token LIMIT ${limit} OFFSET ${offset}`.execute(db);
      return rows.map(toShare);
    },

    async countActive() {
      const { rows } = await sql<{ total: number }>`
        SELECT count(*)::int AS total FROM report_share WHERE expires_at > now()`.execute(db);
      return Number(rows[0]!.total);
    },

    revoke(token, userId) {
      return withTransaction(db, async (trx) => {
        const { rows } = await sql<{ report: string }>`
          DELETE FROM report_share WHERE token = ${token}::uuid RETURNING report`.execute(trx);
        if (!rows[0]) return false;
        await audit('report_share.revoke', token, userId, rows[0].report).execute(trx);
        return true;
      });
    },

    async findActive(token) {
      const { rows } = await sql<Record<string, unknown>>`
        SELECT report, expires_at FROM report_share WHERE token = ${token}::uuid AND expires_at > now()`.execute(
        db,
      );
      const row = rows[0];
      if (!row) return undefined;
      return {
        report: row.report as SharedReport,
        expiresAt: new Date(row.expires_at as string).toISOString(),
      };
    },
  };
}
