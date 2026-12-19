// Partners: a partner's own equipment and wallet, and the office's review of listings and payouts.
// Refreshes on live events (lib/sse.ts).
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  EquipmentApproveInput,
  EquipmentCreateInput,
  EquipmentItem,
  EquipmentRejectInput,
  EquipmentStatus,
  MachineTypeItem,
  PageResult,
  PartnerSummary,
  PayoutCreateInput,
  PayoutItem,
  Wallet,
  WalletLine,
} from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';
import { machineKeys } from '../machines/machines.api';

export type ReviewFilters = { status?: EquipmentStatus; page: number };
export type PartnerFilters = { q?: string; page: number };

export const partnerKeys = {
  all: ['partners'] as const,
  machineTypes: () => [...partnerKeys.all, 'machine-types'] as const,
  myEquipment: (page: number) => [...partnerKeys.all, 'my-equipment', page] as const,
  wallet: () => [...partnerKeys.all, 'wallet'] as const,
  walletLines: (page: number) => [...partnerKeys.all, 'wallet-lines', page] as const,
  payouts: (page: number) => [...partnerKeys.all, 'payouts', page] as const,
  review: (filters: ReviewFilters) => [...partnerKeys.all, 'review', filters] as const,
  list: (filters: PartnerFilters) => [...partnerKeys.all, 'list', filters] as const,
};

// ---------- The partner's own screens ----------

/** The kinds of machine a partner can list. They only change with a migration. */
export function usePartnerMachineTypes() {
  return useQuery({
    queryKey: partnerKeys.machineTypes(),
    queryFn: () => getJson<MachineTypeItem[]>('/partner/machine-types'),
    staleTime: Infinity,
  });
}

export function useMyEquipment(page: number) {
  return useQuery({
    queryKey: partnerKeys.myEquipment(page),
    queryFn: () => getJson<PageResult<EquipmentItem>>(`/partner/equipment${toQueryString({ page })}`),
    placeholderData: keepPreviousData,
  });
}

export function useAddEquipment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: EquipmentCreateInput) => postJson<EquipmentItem>('/partner/equipment', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: partnerKeys.all }),
  });
}

export function useWallet() {
  return useQuery({ queryKey: partnerKeys.wallet(), queryFn: () => getJson<Wallet>('/partner/wallet') });
}

export function useWalletLines(page: number) {
  return useQuery({
    queryKey: partnerKeys.walletLines(page),
    queryFn: () => getJson<PageResult<WalletLine>>(`/partner/wallet/lines${toQueryString({ page })}`),
    placeholderData: keepPreviousData,
  });
}

export function useMyPayouts(page: number) {
  return useQuery({
    queryKey: partnerKeys.payouts(page),
    queryFn: () => getJson<PageResult<PayoutItem>>(`/partner/payouts${toQueryString({ page })}`),
    placeholderData: keepPreviousData,
  });
}

// ---------- The office: review listings and pay partners ----------

export function useEquipmentToReview(filters: ReviewFilters) {
  return useQuery({
    queryKey: partnerKeys.review(filters),
    queryFn: () => getJson<PageResult<EquipmentItem>>(`/partner-equipment${toQueryString(filters)}`),
    placeholderData: keepPreviousData,
  });
}

export function usePartners(filters: PartnerFilters) {
  return useQuery({
    queryKey: partnerKeys.list(filters),
    queryFn: () => getJson<PageResult<PartnerSummary>>(`/partners${toQueryString(filters)}`),
    placeholderData: keepPreviousData,
  });
}

/** Approving adds machines to the fleet, so the fleet list refreshes too. */
export function useApproveEquipment(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: EquipmentApproveInput) =>
      postJson<EquipmentItem>(`/partner-equipment/${id}/approve`, input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: partnerKeys.all }),
        queryClient.invalidateQueries({ queryKey: machineKeys.all }),
      ]),
  });
}

export function useRejectEquipment(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: EquipmentRejectInput) =>
      postJson<EquipmentItem>(`/partner-equipment/${id}/reject`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: partnerKeys.all }),
  });
}

export function useRecordPayout(partnerId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PayoutCreateInput) => postJson<Wallet>(`/partners/${partnerId}/payouts`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: partnerKeys.all }),
  });
}
