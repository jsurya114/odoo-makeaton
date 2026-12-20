// Payments farmers report: the farmer's own bill, dues and reports, and the office's list to accept or reject.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  FarmerBill,
  PageResult,
  PayableDue,
  PaymentClaim,
  PaymentClaimCreateInput,
  PaymentClaimStatus,
} from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';

export const paymentClaimKeys = {
  all: ['payment-claims'] as const,
  bill: (id: number) => [...paymentClaimKeys.all, 'bill', id] as const,
  due: () => [...paymentClaimKeys.all, 'due'] as const,
  mine: (page: number) => [...paymentClaimKeys.all, 'mine', page] as const,
  office: (status: PaymentClaimStatus, page: number) =>
    [...paymentClaimKeys.all, 'office', status, page] as const,
};

export function useMyBill(id: number) {
  return useQuery({
    queryKey: paymentClaimKeys.bill(id),
    queryFn: () => getJson<FarmerBill>(`/my/invoices/${id}`),
  });
}

/** Money, so it is always checked again (standards section 8). */
export function useMyDue() {
  return useQuery({
    queryKey: paymentClaimKeys.due(),
    queryFn: () => getJson<PayableDue>('/my/payments/due'),
    staleTime: 0,
  });
}

export function useMyPayments(page: number) {
  return useQuery({
    queryKey: paymentClaimKeys.mine(page),
    queryFn: () => getJson<PageResult<PaymentClaim>>(`/my/payments${toQueryString({ page, pageSize: 10 })}`),
    placeholderData: keepPreviousData,
  });
}

export function usePaymentClaims(status: PaymentClaimStatus, page: number) {
  return useQuery({
    queryKey: paymentClaimKeys.office(status, page),
    queryFn: () =>
      getJson<PageResult<PaymentClaim>>(`/payment-claims${toQueryString({ status, page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });
}

function useRefreshClaims() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: paymentClaimKeys.all });
}

export function useReportPayment() {
  const refresh = useRefreshClaims();
  return useMutation({
    mutationFn: (input: PaymentClaimCreateInput) => postJson<PaymentClaim>('/my/payments', input),
    onSuccess: refresh,
  });
}

/** Accepts a claim. A claim someone else just decided is refused, so the list is refreshed either way. */
export function useAcceptClaim() {
  const refresh = useRefreshClaims();
  return useMutation({
    mutationFn: (id: number) => postJson<PaymentClaim>(`/payment-claims/${id}/accept`, {}),
    onSettled: refresh,
  });
}

export function useRejectClaim() {
  const refresh = useRefreshClaims();
  return useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      postJson<PaymentClaim>(`/payment-claims/${id}/reject`, { reason }),
    onSettled: refresh,
  });
}
