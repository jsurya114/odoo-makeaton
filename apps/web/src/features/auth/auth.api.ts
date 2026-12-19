// Auth query and mutation helpers keep session state in TanStack Query and the httpOnly cookie.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LoginInput, UserRole } from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { clearOfflineData } from '../jobs/offline/offline.db';

export type { UserRole } from '@dharti/shared';
export type AuthUser = { id: number; fullName?: string; role: UserRole };

export const authKeys = {
  all: ['auth'] as const,
  currentUser: () => [...authKeys.all, 'current-user'] as const,
};

async function fetchCurrentUser() {
  const user = await getJson<AuthUser>('/auth/me');
  return { user };
}

async function createSession(credentials: LoginInput) {
  const user = await postJson<AuthUser>('/auth/login', credentials);
  return { user };
}

async function destroySession() {
  return postJson<void>('/auth/logout', {});
}

const OFFLINE_OWNER_KEY = 'dharti-offline-owner';

/**
 * Signing in again as the same person after a session ran out must not lose work saved without signal, so the
 * phone's offline data is cleared only when a different person signs in.
 */
async function clearOfflineDataForOtherUser(userId: number): Promise<void> {
  if (localStorage.getItem(OFFLINE_OWNER_KEY) !== String(userId)) await clearOfflineData();
  localStorage.setItem(OFFLINE_OWNER_KEY, String(userId));
}

export function useCurrentUser() {
  return useQuery({
    queryKey: authKeys.currentUser(),
    queryFn: fetchCurrentUser,
    staleTime: 0,
    retry: false,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createSession,
    onSuccess: async (session) => {
      // Nothing from an earlier session (an expired one, or another person's) may show for this user.
      queryClient.clear();
      await clearOfflineDataForOtherUser(session.user.id);
      queryClient.setQueryData(authKeys.currentUser(), session);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: destroySession,
    onSuccess: async () => {
      // Every cached answer goes, not only the sign-in: farmer names, phones and balances must not outlive the session.
      queryClient.clear();
      await clearOfflineData();
    },
  });
}
