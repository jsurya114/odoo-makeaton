// Sign-up requests for the owner: list them, approve or reject. Refreshes on live events (lib/sse.ts).
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  PageResult,
  SignupApproveInput,
  SignupRejectInput,
  SignupRequestItem,
  SignupStatus,
} from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';

export type SignupFilters = { status?: SignupStatus; page: number };

export const signupKeys = {
  all: ['signup-requests'] as const,
  list: (filters: SignupFilters) => [...signupKeys.all, 'list', filters] as const,
};

export function useSignupRequests(filters: SignupFilters) {
  return useQuery({
    queryKey: signupKeys.list(filters),
    queryFn: () => getJson<PageResult<SignupRequestItem>>(`/signup-requests${toQueryString(filters)}`),
    placeholderData: keepPreviousData,
  });
}

export function useApproveSignup(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SignupApproveInput) =>
      postJson<SignupRequestItem>(`/signup-requests/${id}/approve`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: signupKeys.all }),
  });
}

export function useRejectSignup(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SignupRejectInput) =>
      postJson<SignupRequestItem>(`/signup-requests/${id}/reject`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: signupKeys.all }),
  });
}
