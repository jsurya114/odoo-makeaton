// Auth query and mutation helpers keep session state in TanStack Query and the httpOnly cookie.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  FarmerSignupInput,
  LoginInput,
  PartnerSignupInput,
  SignupRequestInput,
  UserRole,
} from '@dharti/shared';
import { beginAuthChange, endAuthChange, getJson, postJson, setAccountId } from '../../lib/api-client';
import { clearOfflineData, openOfflineData, suspendOfflineData } from '../jobs/offline/offline.db';

export type { UserRole } from '@dharti/shared';
export type AuthUser = { id: number; fullName?: string; role: UserRole };

export const authKeys = {
  all: ['auth'] as const,
  currentUser: () => [...authKeys.all, 'current-user'] as const,
};

// Auth queries can finish after a different account starts signing in. Never open that stale session.
let authGeneration = 0;

function beginLogin() {
  authGeneration += 1;
  suspendOfflineData();
}

async function fetchCurrentUser({ signal }: { signal: AbortSignal }) {
  const requested = authGeneration;
  const user = await getJson<AuthUser>('/auth/me', signal);
  if (signal.aborted || requested !== authGeneration) throw new Error('Session changed');
  setAccountId(user.id);
  await openOfflineData(user.id, signal);
  if (signal.aborted || requested !== authGeneration) throw new Error('Session changed');
  return { user };
}

async function createSession(credentials: LoginInput) {
  await beginAuthChange();
  try {
    beginLogin();
    const user = await postJson<AuthUser>('/auth/login', credentials);
    setAccountId(user.id);
    return { user };
  } finally {
    endAuthChange();
  }
}

async function createPartner(input: PartnerSignupInput) {
  await beginAuthChange();
  try {
    beginLogin();
    const user = await postJson<AuthUser>('/auth/register', input);
    setAccountId(user.id);
    return { user };
  } finally {
    endAuthChange();
  }
}

async function destroySession() {
  await beginAuthChange();
  try {
    return await postJson<void>('/auth/logout', {});
  } finally {
    endAuthChange();
  }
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
    authGeneration += 1;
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

/** Staff and operators only ask: nobody is signed in until the owner approves the request. */
export function useRequestAccess() {
  return useMutation({
    mutationFn: (input: SignupRequestInput) => postJson<{ status: 'pending' }>('/auth/request-access', input),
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
      authGeneration += 1;
      queryClient.clear();
      await clearOfflineData();
    },
  });
}
