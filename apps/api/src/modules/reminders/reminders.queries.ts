// What a reminder needs to know: who owes money, and who still holds a tool. Balances come from farmer_balance
// and lateness from tool_checkout_settlement, so nothing is calculated here. "Today" is the day in India.

import type { LanguageCode } from '@dharti/shared';
import { sql, type Kysely } from 'kysely';
import type { Database } from '../../lib/db.ts';

interface Recipient {
  fullName: string;
  phone: string;
  language: LanguageCode;
  /** The day in India, for the once-a-day key. */
  today: string;
}

export interface DuesToRemind extends Recipient {
  balanceDue: string;
  isDue: boolean;
}

export interface ToolToRemind extends Recipient {
  /** The tool in the farmer's language, with its code: "बैटरी स्प्रेयर SPR-07". */
  toolName: string;
  /** The day in India as DD/MM/YYYY, which reads the same in Hindi and English. */
  dueOn: string;
  dailyRate: string;
  isLate: boolean;
}

export interface RemindersStore {
  findDues(farmerId: number): Promise<DuesToRemind | undefined>;
  findTool(checkoutId: number): Promise<ToolToRemind | undefined>;
}

const TODAY = sql<string>`(now() AT TIME ZONE 'Asia/Kolkata')::date::text`;

export function createRemindersStore(db: Kysely<Database>): RemindersStore {
  return {
    async findDues(farmerId) {
      const { rows } = await sql<DuesToRemind>`
        SELECT f.full_name AS "fullName", f.phone, f.preferred_language AS language, ${TODAY} AS today,
               round(fb.balance_due, 2)::text AS "balanceDue", fb.balance_due > 0 AS "isDue"
        FROM farmer f
        JOIN farmer_balance fb ON fb.farmer_id = f.id
        WHERE f.id = ${farmerId}`.execute(db);
      return rows[0];
    },

    async findTool(checkoutId) {
      const { rows } = await sql<ToolToRemind>`
        SELECT f.full_name AS "fullName", f.phone, f.preferred_language AS language, ${TODAY} AS today,
               concat_ws(' ', CASE f.preferred_language WHEN 'hi' THEN rs.name_hi ELSE rs.name END, t.code) AS "toolName",
               to_char(tc.due_back_at AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY') AS "dueOn",
               tc.daily_rate::text AS "dailyRate", s.is_overdue_now AS "isLate"
        FROM tool_checkout tc
        JOIN tool_checkout_settlement s ON s.tool_checkout_id = tc.id
        JOIN tool t ON t.id = tc.tool_id
        JOIN rental_service rs ON rs.id = t.rental_service_id
        JOIN farmer f ON f.id = tc.farmer_id
        WHERE tc.id = ${checkoutId}`.execute(db);
      return rows[0];
    },
  };
}
