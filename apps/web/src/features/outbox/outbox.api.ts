// Outbox: the messages the system wants sent. Staff pass each one on and mark it. Pages are cursor pages.
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { CursorPageResult, OutboxItem, OutboxStatus } from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';

export const OUTBOX_PAGE_SIZE = 20;

export const outboxKeys = {
  all: ['outbox'] as const,
  list: (status: OutboxStatus) => [...outboxKeys.all, 'list', status] as const,
};

/** Newest first; "load more" sends the cursor of the page before. */
export function useOutbox(status: OutboxStatus) {
  return useInfiniteQuery({
    queryKey: outboxKeys.list(status),
    queryFn: ({ pageParam }) =>
      getJson<CursorPageResult<OutboxItem>>(
        `/outbox${toQueryString({ status, limit: OUTBOX_PAGE_SIZE, cursor: pageParam })}`,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useMarkOutbox() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, as }: { id: number; as: 'sent' | 'failed' }) =>
      postJson<void>(`/outbox/${id}/${as}`, {}),
    onSettled: () => queryClient.invalidateQueries({ queryKey: outboxKeys.all }),
  });
}
