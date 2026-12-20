// The only SQL for sign-in: find a user by phone.

import type { Kysely } from 'kysely';
import type { Database } from '../../lib/db.ts';

export interface LoginUser {
  id: number;
  fullName: string;
  role: string;
  isActive: boolean;
  passwordHash: string;
  sessionVersion: number;
}

export type UserFinder = (phone: string) => Promise<LoginUser | undefined>;

export function createUserFinder(db: Kysely<Database>): UserFinder {
  return async (phone) => {
    const row = await db
      .selectFrom('app_user')
      .select(['id', 'full_name', 'role', 'is_active', 'password_hash', 'session_version'])
      .where('phone', '=', phone)
      .executeTakeFirst();
    return row
      ? {
          id: Number(row.id),
          fullName: row.full_name,
          role: String(row.role),
          isActive: row.is_active,
          passwordHash: row.password_hash,
          sessionVersion: row.session_version,
        }
      : undefined;
  };
}
