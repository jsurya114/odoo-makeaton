// Auth query and mutation helpers keep session state in TanStack Query and the httpOnly cookie.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FarmerSignupInput, LoginInput, PartnerSignupInput, UserRole } from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { clearOfflineData, openOfflineData } from '../jobs/offline/offline.db';

export type { UserRole } from '@dharti/shared';
export type AuthUser = { id: number; fullName?: string; role: UserRole };

export const authKeys = {
  all: ['auth'] as const,
  currentUser: () => [...authKeys.all, 'current-user'] as const,
};

async function fetchCurrentUser() {
  const user = await getJson<AuthUser>('/auth/me');
  // A session found on opening the app opens that person's offline data, as signing in does.
  await openOfflineData(user.id);
  return { user };
}

async function createSession(credentials: LoginInput) {
  const user = await postJson<AuthUser>('/auth/login', credentials);
  return { user };
}

async function createPartner(input: PartnerSignupInput) {
  const user = await postJson<AuthUser>('/auth/register', input);
  return { user };
}

async function destroySession() {
  return postJson<void>('/auth/logout', {});
}

export function useCurrentUser() {
  return useQuery({
    queryKey: authKeys.currentUser(),
    queryFn: fetchCurrentUser,
    staleTime: 0,
    retry: false,
  });
}

/** Starts showing a new session: nothing from an earlier one (an expired one, or another person's) may show. */
function useStartSession() {
  const queryClient = useQueryClient();
  return async (session: { user: AuthUser }) => {
    queryClient.clear();
    // Opens this person's offline data; another person's is deleted first.
    await openOfflineData(session.user.id);
    queryClient.setQueryData(authKeys.currentUser(), session);
  };
}

export function useLogin() {
  const startSession = useStartSession();
  return useMutation({ mutationFn: createSession, onSuccess: startSession });
}

/** A new farmer asks for a login. Nobody is signed in: the office calls the number first. */
export function useFarmerSignUp() {
  return useMutation({
    mutationFn: (input: FarmerSignupInput) => postJson<void>('/auth/farmer-signup', input),
  });
}

/** A partner signs up and is signed in at once. */
export function useSignUp() {
  const startSession = useStartSession();
  return useMutation({ mutationFn: createPartner, onSuccess: startSession });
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
