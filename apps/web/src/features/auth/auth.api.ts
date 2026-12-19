// Auth query and mutation helpers keep session state in TanStack Query and the httpOnly cookie.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, postJson } from '../../lib/api-client';

export type UserRole = 'owner' | 'office' | 'operator' | 'mechanic';
export type AuthUser = { id: string; fullName: string; role: UserRole };
export type LoginCredentials = { phone: string; password: string } | { phone: string; pin: string };
type AuthResponse = { user: AuthUser };

export const authKeys = {
  all: ['auth'] as const,
  currentUser: () => [...authKeys.all, 'current-user'] as const,
};

async function fetchCurrentUser() {
  return getJson<AuthResponse>('/auth/me');
}

async function createSession(credentials: LoginCredentials) {
  return postJson<AuthResponse>('/auth/login', credentials);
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
