// All SQL for partners: signing up, equipment listings and their review, and the wallet. Earnings come from the
// partner_wallet_line and partner_wallet views (migration 0010); nothing about money is calculated here.
// Every change made by the office is written to the audit log in the same transaction.

import { sql, type Kysely, type RawBuilder } from 'kysely';
import type {
  EquipmentCreateInput,
  EquipmentItem,
  EquipmentStatus,
  PartnerSummary,
  PayoutCreateInput,
  PayoutItem,
  Wallet,
  WalletLine,
} from '@dharti/shared';
import { withTransaction, type Database } from '../../lib/db.ts';
import { containsPattern } from '../../lib/search.ts';

type Row = Record<string, unknown>;

export interface NewPartner {
  fullName: string;
  phone: string;
  passwordHash: string;
  villageId: number | null;
  upiId: string | null;
}

/** Which listings to show: one partner's own, or every partner's for the office. */
export interface EquipmentFilters {
  partnerId?: number | undefined;
  status?: EquipmentStatus | undefined;
}

export type ReviewResult = { outcome: 'done' } | { outcome: 'not_found' } | { outcome: 'reviewed' };
export type PayoutResult =
  { outcome: 'done'; id: number } | { outcome: 'not_found' } | { outcome: 'over_balance'; balance: string };

export interface PartnersStore {
  /** Adds the user and the partner row together, and returns the user's id. A taken phone is refused by app_user_phone_key. */
  createPartner(partner: NewPartner): Promise<number>;
  listEquipment(filters: EquipmentFilters, limit: number, offset: number): Promise<EquipmentItem[]>;
  countEquipment(filters: EquipmentFilters): Promise<number>;
  findEquipment(id: number): Promise<EquipmentItem | undefined>;
  createEquipment(partnerId: number, input: EquipmentCreateInput): Promise<number>;
  /** Approves a pending listing and adds one machine per unit, with the next free codes of its type (TR-09, TR-10). */
  approve(id: number, reviewerId: number, sharePercent: number): Promise<ReviewResult>;
  reject(id: number, reviewerId: number, reason: string): Promise<ReviewResult>;
  wallet(partnerId: number): Promise<Wallet | undefined>;
  listWalletLines(partnerId: number, limit: number, offset: number): Promise<WalletLine[]>;
  countWalletLines(partnerId: number): Promise<number>;
  listPayouts(partnerId: number, limit: number, offset: number): Promise<PayoutItem[]>;
  countPayouts(partnerId: number): Promise<number>;
  listPartners(q: string | undefined, limit: number, offset: number): Promise<PartnerSummary[]>;
  countPartners(q: string | undefined): Promise<number>;
  /** Records a payout unless it is more than the balance. The partner row is locked, so two payouts cannot overdraw. */
  recordPayout(partnerId: number, payout: PayoutCreateInput, recordedBy: number): Promise<PayoutResult>;
}

const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
const instant = (value: unknown) => (value === null ? null : new Date(value as string).toISOString());

const toEquipment = (row: Row): EquipmentItem => ({
  id: Number(row.id),
  partnerId: Number(row.partner_id),
  partnerName: String(row.partner_name),
  machineTypeId: Number(row.machine_type_id),
  machineType: String(row.machine_type),
  makeModel: String(row.make_model),
  quantity: Number(row.quantity),
  purchaseYear: row.purchase_year === null ? null : Number(row.purchase_year),
  registrationNo: text(row.registration_no),
  condition: row.condition as EquipmentItem['condition'],
  engineHours: text(row.engine_hours),
  lastServiceOn: text(row.last_service_on),
  lastServiceEngineHours: text(row.last_service_engine_hours),
  notes: text(row.notes),
  status: row.status as EquipmentStatus,
  sharePercent: text(row.partner_share_percent),
  rejectReason: text(row.reject_reason),
  createdAt: instant(row.created_at)!,
  reviewedAt: instant(row.reviewed_at),
  machineCodes: (row.machine_codes as string[]) ?? [],
});

const toWallet = (row: Row): Wallet => ({
  earned: String(row.earned),
  paidOut: String(row.paid_out),
  balance: String(row.balance),
});

const EQUIPMENT_SELECT = sql`
  SELECT e.id, e.partner_id, u.full_name AS partner_name, e.machine_type_id, mt.name AS machine_type, e.make_model,
         e.quantity, e.purchase_year, e.registration_no, e.condition, e.engine_hours,
         to_char(e.last_service_on, 'YYYY-MM-DD') AS last_service_on, e.last_service_engine_hours, e.notes, e.status,
         e.partner_share_percent, e.reject_reason, e.created_at, e.reviewed_at,
         ARRAY(SELECT m.code FROM machine m WHERE m.partner_equipment_id = e.id ORDER BY m.code) AS machine_codes
  FROM partner_equipment e
  JOIN app_user u      ON u.id = e.partner_id
  JOIN machine_type mt ON mt.id = e.machine_type_id`;

const equipmentWhere = (filters: EquipmentFilters) => sql`
  WHERE (${filters.partnerId ?? null}::bigint IS NULL OR e.partner_id = ${filters.partnerId ?? null})
    AND (${filters.status ?? null}::equipment_status IS NULL OR e.status = ${filters.status ?? null}::equipment_status)`;

const partnerWhere = (q: string | undefined) => {
  const pattern = q ? containsPattern(q) : null;
  return sql`WHERE (${pattern}::text IS NULL OR u.full_name ILIKE ${pattern} OR u.phone LIKE ${pattern})`;
};

const audit = (actorId: number, action: string, entity: string, entityId: number, details: object) =>
  sql`INSERT INTO audit_log (actor_id, action, entity, entity_id, details)
      VALUES (${actorId}, ${action}, ${entity}, ${entityId}, ${JSON.stringify(details)}::jsonb)`;

async function count(db: Kysely<Database>, query: RawBuilder<unknown>): Promise<number> {
  const { rows } = await sql<{
    total: number;
  }>`SELECT count(*)::int AS total FROM (${query}) AS counted`.execute(db);
  return Number(rows[0]!.total);
}

export function createPartnersStore(db: Kysely<Database>): PartnersStore {
  /** Locks a pending listing for review; says why when it cannot be reviewed. */
  async function lockPending(trx: Kysely<Database>, id: number): Promise<ReviewResult> {
    const { rows } = await sql<{ status: string }>`
      SELECT status FROM partner_equipment WHERE id = ${id} FOR UPDATE`.execute(trx);
    if (!rows[0]) return { outcome: 'not_found' };
    return rows[0].status === 'pending' ? { outcome: 'done' } : { outcome: 'reviewed' };
  }

  return {
    createPartner(partner) {
      return withTransaction(db, async (trx) => {
        const { rows } = await sql<{ id: number }>`
          INSERT INTO app_user (full_name, phone, role, password_hash)
          VALUES (${partner.fullName}, ${partner.phone}, 'partner', ${partner.passwordHash})
          RETURNING id`.execute(trx);
        const id = Number(rows[0]!.id);
        await sql`INSERT INTO partner (user_id, village_id, upi_id)
                  VALUES (${id}, ${partner.villageId}, ${partner.upiId})`.execute(trx);
        return id;
      });
    },

    async listEquipment(filters, limit, offset) {
      // A partner sees their newest listing first; the office reviews the oldest first.
      const order = filters.partnerId === undefined ? sql`e.id` : sql`e.id DESC`;
      const { rows } = await sql<Row>`${EQUIPMENT_SELECT} ${equipmentWhere(filters)}
        ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`.execute(db);
      return rows.map(toEquipment);
    },

    countEquipment: (filters) => count(db, sql`SELECT 1 FROM partner_equipment e ${equipmentWhere(filters)}`),

    async findEquipment(id) {
      const { rows } = await sql<Row>`${EQUIPMENT_SELECT} WHERE e.id = ${id}`.execute(db);
      return rows[0] ? toEquipment(rows[0]) : undefined;
    },

    async createEquipment(partnerId, input) {
      const { rows } = await sql<{ id: number }>`
        INSERT INTO partner_equipment (partner_id, machine_type_id, make_model, quantity, purchase_year, registration_no,
                                       condition, engine_hours, last_service_on, last_service_engine_hours, notes)
        VALUES (${partnerId}, ${input.machineTypeId}, ${input.makeModel}, ${input.quantity},
                ${input.purchaseYear ?? null}, ${input.registrationNo ?? null}, ${input.condition},
                ${input.engineHours ?? null}, ${input.lastServiceOn ?? null}, ${input.lastServiceEngineHours ?? null},
                ${input.notes ?? null})
        RETURNING id`.execute(db);
      return Number(rows[0]!.id);
    },

    approve(id, reviewerId, sharePercent) {
      return withTransaction(db, async (trx) => {
        const locked = await lockPending(trx, id);
        if (locked.outcome !== 'done') return locked;
        await sql`UPDATE partner_equipment
                  SET status = 'approved', partner_share_percent = ${sharePercent},
                      reviewed_by = ${reviewerId}, reviewed_at = now()
                  WHERE id = ${id}`.execute(trx);
        // One approval at a time picks codes, so two approvals cannot pick the same next number.
        await sql`SELECT pg_advisory_xact_lock(hashtext('machine.code'))`.execute(trx);
        // The prefix is the one this type's machines already use (TR for tractors), else the type code's first letters.
        const { rows } = await sql<{ code: string }>`
          WITH listing AS (
            SELECT e.*, coalesce(
                     (SELECT substring(m.code FROM '^([A-Z]+)-[0-9]+$') FROM machine m
                      WHERE m.machine_type_id = e.machine_type_id AND m.code ~ '^[A-Z]+-[0-9]+$'
                      ORDER BY m.id LIMIT 1),
                     upper(left(mt.code, 2))) AS prefix
            FROM partner_equipment e JOIN machine_type mt ON mt.id = e.machine_type_id
            WHERE e.id = ${id}
          ), numbered AS (
            SELECT l.*, coalesce((SELECT max(substring(m.code FROM '-([0-9]+)$')::int) FROM machine m
                                  WHERE m.code ~ ('^' || l.prefix || '-[0-9]+$')), 0) AS last_no
            FROM listing l
          )
          INSERT INTO machine (code, machine_type_id, make_model, engine_hours, last_service_engine_hours,
                               partner_equipment_id)
          SELECT format('%s-%s', prefix, lpad((last_no + n)::text, 2, '0')), machine_type_id, make_model,
                 coalesce(engine_hours, 0), coalesce(last_service_engine_hours, engine_hours, 0), id
          FROM numbered CROSS JOIN generate_series(1, quantity) AS n
          RETURNING code`.execute(trx);
        await audit(reviewerId, 'partner_equipment.approve', 'partner_equipment', id, {
          sharePercent,
          machineCodes: rows.map((row) => row.code),
        }).execute(trx);
        return { outcome: 'done' } as const;
      });
    },

    reject(id, reviewerId, reason) {
      return withTransaction(db, async (trx) => {
        const locked = await lockPending(trx, id);
        if (locked.outcome !== 'done') return locked;
        await sql`UPDATE partner_equipment
                  SET status = 'rejected', reject_reason = ${reason}, reviewed_by = ${reviewerId}, reviewed_at = now()
                  WHERE id = ${id}`.execute(trx);
        await audit(reviewerId, 'partner_equipment.reject', 'partner_equipment', id, { reason }).execute(trx);
        return { outcome: 'done' } as const;
      });
    },

    async wallet(partnerId) {
      const { rows } = await sql<Row>`
        SELECT earned, paid_out, balance FROM partner_wallet WHERE partner_id = ${partnerId}`.execute(db);
      return rows[0] ? toWallet(rows[0]) : undefined;
    },

    async listWalletLines(partnerId, limit, offset) {
      const { rows } = await sql<Row>`
        SELECT invoice_line_id, invoice_no, to_char(issued_on, 'YYYY-MM-DD') AS issued_on, machine_code, description,
               line_amount, machines, partner_share_percent, partner_amount
        FROM partner_wallet_line WHERE partner_id = ${partnerId}
        ORDER BY issued_on DESC, invoice_line_id DESC, machine_code LIMIT ${limit} OFFSET ${offset}`.execute(
        db,
      );
      return rows.map((row) => ({
        invoiceLineId: Number(row.invoice_line_id),
        invoiceNo: String(row.invoice_no),
        issuedOn: String(row.issued_on),
        machineCode: String(row.machine_code),
        description: String(row.description),
        lineAmount: String(row.line_amount),
        machines: Number(row.machines),
        sharePercent: String(row.partner_share_percent),
        partnerAmount: String(row.partner_amount),
      }));
    },

    countWalletLines: (partnerId) =>
      count(db, sql`SELECT 1 FROM partner_wallet_line WHERE partner_id = ${partnerId}`),

    async listPayouts(partnerId, limit, offset) {
      const { rows } = await sql<Row>`
        SELECT id, amount, to_char(paid_on, 'YYYY-MM-DD') AS paid_on, method, reference
        FROM partner_payout WHERE partner_id = ${partnerId}
        ORDER BY paid_on DESC, id DESC LIMIT ${limit} OFFSET ${offset}`.execute(db);
      return rows.map((row) => ({
        id: Number(row.id),
        amount: String(row.amount),
        paidOn: String(row.paid_on),
        method: row.method as PayoutItem['method'],
        reference: text(row.reference),
      }));
    },

    countPayouts: (partnerId) => count(db, sql`SELECT 1 FROM partner_payout WHERE partner_id = ${partnerId}`),

    async listPartners(q, limit, offset) {
      const { rows } = await sql<Row>`
        SELECT u.id, u.full_name, u.phone, u.is_active, v.name AS village, p.upi_id, w.earned, w.paid_out, w.balance
        FROM partner p
        JOIN app_user u       ON u.id = p.user_id
        JOIN partner_wallet w ON w.partner_id = p.user_id
        LEFT JOIN village v   ON v.id = p.village_id
        ${partnerWhere(q)}
        ORDER BY w.balance DESC, u.full_name, u.id LIMIT ${limit} OFFSET ${offset}`.execute(db);
      return rows.map((row) => ({
        id: Number(row.id),
        fullName: String(row.full_name),
        phone: String(row.phone),
        village: text(row.village),
        upiId: text(row.upi_id),
        isActive: Boolean(row.is_active),
        ...toWallet(row),
      }));
    },

    countPartners: (q) =>
      count(db, sql`SELECT 1 FROM partner p JOIN app_user u ON u.id = p.user_id ${partnerWhere(q)}`),

    recordPayout(partnerId, payout, recordedBy) {
      return withTransaction(db, async (trx): Promise<PayoutResult> => {
        const locked = await sql`SELECT 1 FROM partner WHERE user_id = ${partnerId} FOR UPDATE`.execute(trx);
        if (locked.rows.length === 0) return { outcome: 'not_found' };
        const { rows: owed } = await sql<{ over: boolean; balance: string }>`
          SELECT balance < ${payout.amount}::numeric AS over, balance::text AS balance
          FROM partner_wallet WHERE partner_id = ${partnerId}`.execute(trx);
        if (owed[0]!.over) return { outcome: 'over_balance', balance: owed[0]!.balance };
        const { rows } = await sql<{ id: number }>`
          INSERT INTO partner_payout (partner_id, amount, paid_on, method, reference, recorded_by)
          VALUES (${partnerId}, ${payout.amount}, ${payout.paidOn}, ${payout.method}, ${payout.reference ?? null},
                  ${recordedBy})
          RETURNING id`.execute(trx);
        const id = Number(rows[0]!.id);
        await audit(recordedBy, 'partner_payout.create', 'partner_payout', id, {
          partnerId,
          amount: payout.amount,
          method: payout.method,
        }).execute(trx);
        return { outcome: 'done', id };
      });
    },
  };
}
