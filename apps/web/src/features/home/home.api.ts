// The few small reads the overview needs that no other screen has: farmers who owe money, biggest first.
import { useQuery } from '@tanstack/react-query';
import type { PageResult } from '@dharti/shared';
import { getJson } from '../../lib/api-client';

export type DueRow = {
  farmerId: number;
  fullName: string;
  phone: string;
  villageId: number;
  totalBilled: string;
  totalPaid: string;
  balanceDue: string;
  oldestDueOn: string | null;
};

export function useTopDues() {
  return useQuery({
    queryKey: ['khata', 'owing', 'top'],
    queryFn: () => getJson<PageResult<DueRow>>('/khata?owing=true&page=1&pageSize=5'),
  });
}
