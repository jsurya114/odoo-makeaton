// Bills, payments, khata and reminders. Staff only. A bill and a payment change what the farmer owes, so both
// refresh the khata. A reminder leaves a message in the outbox.
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  CursorPageResult,
  InvoiceCreateInput,
  KhataItem,
  PageResult,
  PaymentCreateInput,
  ReminderResult,
} from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';
import { jobKeys } from '../jobs/jobs.api';
import { outboxKeys } from '../outbox/outbox.api';

/** What the bill shows: its number, what the farmer owes for it, and the lines it is made of. */
export interface InvoiceView {
  id: number;
  invoiceNo: string;
  total: string;
  isVoid: boolean;
}

/** A bill in a farmer's khata. */
export interface BillRow {
  id: number;
  invoiceNo: string;
  issuedOn: string;
  dueOn: string;
  total: string;
}

/** A payment in a farmer's khata. */
export interface ReceiptRow {
  id: number;
  amount: string;
  method: PaymentCreateInput['method'];
  reference: string | null;
  receivedAt: string;
  receivedByName: string;
}

export type KhataFilters = { q?: string; villageId?: number; owing?: 'true' | 'false'; page: number };

export type ReminderTarget = { kind: 'dues'; farmerId: number } | { kind: 'tool'; checkoutId: number };

/** Bills and payments shown at a time on one farmer's khata. */
const KHATA_ROWS = 10;

export const billingKeys = {
  all: ['billing'] as const,
  invoice: (id: number) => [...billingKeys.all, 'invoice', id] as const,
  khata: (farmerId: number) => [...billingKeys.all, 'khata', farmerId] as const,
  khataList: (filters: KhataFilters) => [...billingKeys.all, 'khata-list', filters] as const,
  bills: (farmerId: number, page: number) => [...billingKeys.all, 'bills', farmerId, page] as const,
  receipts: (farmerId: number) => [...billingKeys.all, 'receipts', farmerId] as const,
};

export function useInvoice(id: number | null) {
  return useQuery({
    queryKey: billingKeys.invoice(id ?? 0),
    queryFn: () => getJson<InvoiceView>(`/invoices/${id}`),
    enabled: id !== null,
  });
}

export function useKhata(farmerId: number) {
  return useQuery({
    queryKey: billingKeys.khata(farmerId),
    queryFn: () => getJson<KhataItem>(`/khata/${farmerId}`),
  });
}

/** Farmers by what they owe, the most first. */
export function useKhataList(filters: KhataFilters) {
  return useQuery({
    queryKey: billingKeys.khataList(filters),
    queryFn: () => getJson<PageResult<KhataItem>>(`/khata${toQueryString(filters)}`),
    placeholderData: keepPreviousData,
  });
}

export function useFarmerBills(farmerId: number, page: number) {
  return useQuery({
    queryKey: billingKeys.bills(farmerId, page),
    queryFn: () =>
      getJson<PageResult<BillRow>>(`/invoices${toQueryString({ farmerId, page, pageSize: KHATA_ROWS })}`),
    placeholderData: keepPreviousData,
  });
}

/** Newest first; "load more" sends the cursor of the page before. */
export function useFarmerReceipts(farmerId: number) {
  return useInfiniteQuery({
    queryKey: billingKeys.receipts(farmerId),
    queryFn: ({ pageParam }) =>
      getJson<CursorPageResult<ReceiptRow>>(
        `/payments${toQueryString({ farmerId, limit: KHATA_ROWS, cursor: pageParam })}`,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Leaves a reminder in the outbox. The answer says if the farmer was already reminded today. */
export function useSendReminder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (target: ReminderTarget) =>
      postJson<ReminderResult>(
        target.kind === 'dues'
          ? `/khata/${target.farmerId}/reminder`
          : `/tool-checkouts/${target.checkoutId}/reminder`,
        {},
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: outboxKeys.all }),
  });
}

/** Bills job cards. The job card now shows its bill, so the jobs are refreshed with the khata. */
export function useCreateInvoice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: InvoiceCreateInput) => postJson<InvoiceView>('/invoices', input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: billingKeys.all }),
        queryClient.invalidateQueries({ queryKey: jobKeys.all }),
      ]),
  });
}

export function useRecordPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PaymentCreateInput) => postJson<{ id: number }>('/payments', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: billingKeys.all }),
  });
}
