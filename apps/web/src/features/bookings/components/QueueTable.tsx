// The waiting list, in the order the API serves it: priority first, then who asked first.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { Pagination } from '../../../components/common/Pagination';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { ui } from '../../../lib/ui';
import { useQueue, type QueueEntry } from '../bookings.api';

type QueueRow = QueueEntry & { id: number };

export function QueueTable({ onManage }: { onManage: (entry: QueueEntry) => void }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const queue = useQueue(page);
  const columns: DataColumn<QueueRow>[] = [
    {
      key: 'position',
      header: t('board.queue.position'),
      render: (row) => (
        <span className="grid size-8 place-items-center rounded-full bg-canvas text-sm font-bold tabular-nums">
          {row.position}
        </span>
      ),
    },
    {
      key: 'farmer',
      header: t('board.queue.farmer'),
      render: (row) => <span className="font-semibold">{row.farmerName}</span>,
    },
    { key: 'village', header: t('board.queue.village'), render: (row) => row.villageName },
    { key: 'service', header: t('board.queue.service'), render: (row) => row.serviceName },
    { key: 'date', header: t('board.queue.preferredDate'), render: (row) => row.preferredDate },
    {
      key: 'priority',
      header: t('board.queue.priority'),
      render: (row) =>
        row.priority > 0 ? (
          <span className="grid justify-items-start gap-1 max-xl:justify-items-end">
            <StatusBadge tone="accent" dot label={t('board.queue.jumped')} />
            {row.overrideReason && (
              <span className="max-w-48 whitespace-normal text-xs text-muted">{row.overrideReason}</span>
            )}
          </span>
        ) : (
          <StatusBadge label={t('board.queue.normal')} />
        ),
    },
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <button
          type="button"
          className={ui.secondary}
          aria-label={t('board.actions.manageFor', { name: row.farmerName })}
          onClick={() => onManage(row)}
        >
          {t('board.actions.giveSlot')}
        </button>
      ),
    },
  ];
  const rows: QueueRow[] = (queue.data?.items ?? []).map((entry) => ({ ...entry, id: entry.bookingId }));
  const current = queue.data?.page ?? page;
  const pages = queue.data?.pages ?? 1;

  return (
    <div className="grid gap-3">
      <DataTable
        dense
        columns={columns}
        rows={rows}
        isLoading={queue.isPending}
        {...(queue.error ? { error: t('table.error') } : {})}
        onRetry={() => void queue.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={t('board.queue.empty')}
      />
      <Pagination
        page={current}
        pages={pages}
        onPageChange={setPage}
        previousLabel={t('common.previous')}
        nextLabel={t('common.next')}
        pageLabel={t('common.page', { current, total: pages })}
        navigationLabel={t('common.pagination')}
      />
    </div>
  );
}
