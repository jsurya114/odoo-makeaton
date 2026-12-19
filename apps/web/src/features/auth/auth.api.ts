// Auth query and mutation helpers keep session state in TanStack Query and the httpOnly cookie.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LoginInput, UserRole } from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';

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
      queryClient.setQueryData(authKeys.currentUser(), session);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: destroySession,
    onSuccess: async () => {
      await queryClient.removeQueries({ queryKey: authKeys.all });
    },
  });
}
