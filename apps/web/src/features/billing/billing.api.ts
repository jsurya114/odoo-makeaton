// Bills and payments for the review screen: bill one confirmed job, record what the farmer paid, and read the
// farmer's khata. Staff only. A bill and a payment change what the farmer owes, so both refresh the khata.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InvoiceCreateInput, PaymentCreateInput } from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { jobKeys } from '../jobs/jobs.api';

/** What the bill shows: its number, what the farmer owes for it, and the lines it is made of. */
export interface InvoiceView {
  id: number;
  invoiceNo: string;
  total: string;
  isVoid: boolean;
}

/** A farmer's khata: what was billed, what was paid and what is still due. */
export interface KhataView {
  farmerId: number;
  totalBilled: string;
  totalPaid: string;
  balanceDue: string;
}

export const billingKeys = {
  all: ['billing'] as const,
  invoice: (id: number) => [...billingKeys.all, 'invoice', id] as const,
  khata: (farmerId: number) => [...billingKeys.all, 'khata', farmerId] as const,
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
    queryFn: () => getJson<KhataView>(`/khata/${farmerId}`),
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
