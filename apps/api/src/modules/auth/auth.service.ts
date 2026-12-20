// Sign-in rules: check the secret against the stored hash, refuse inactive users, and never reveal
// whether the phone number or the secret was wrong.

import bcrypt from 'bcryptjs';
import type { LoginInput } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { UserFinder } from './auth.queries.ts';

// Compared against when the phone is unknown, so a missing user takes as long as a wrong secret.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-secret', 10);
const REFUSED = 'The phone number or password is not right';

export interface SessionUser {
  id: number;
  fullName: string;
  role: string;
}

export async function authenticate(
  findUser: UserFinder,
  input: LoginInput,
): Promise<SessionUser & { sessionVersion: number }> {
  const user = await findUser(input.phone);
  const matches = await bcrypt.compare(input.secret, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matches || !user.isActive) throw new HttpError(401, REFUSED, undefined, 'BAD_LOGIN');
  return {
    id: user.id,
    fullName: user.fullName,
    role: user.role,
    sessionVersion: user.sessionVersion,
  };
}

export function hashSecret(secret: string): Promise<string> {
  return bcrypt.hash(secret, 10);
}
