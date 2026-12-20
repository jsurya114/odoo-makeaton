// The message outbox: texts the system wants sent. We send none ourselves; staff pass each one on and mark it.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { OUTBOX_STATUSES, type OutboxItem } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { InstantDateTimeText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { SelectField } from '../../../components/common/SelectField';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { ApiError } from '../../../lib/api-client';
import { useMarkOutbox, useOutbox } from '../outbox.api';

export function OutboxPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [markError, setMarkError] = useState<string | null>(null);
  const status = OUTBOX_STATUSES.find((value) => value === params.get('status')) ?? 'queued';
  const outbox = useOutbox(status);
  const mark = useMarkOutbox();
  const rows = outbox.data?.pages.flatMap((page) => page.items) ?? [];

  useEffect(() => {
    document.title = `${t('outbox.title')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  async function markAs(id: number, as: 'sent' | 'failed') {
    setMarkError(null);
    try {
      await mark.mutateAsync({ id, as });
    } catch (error: unknown) {
      setMarkError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  const columns: DataColumn<OutboxItem>[] = [
    {
      key: 'created',
      header: t('outbox.created'),
      render: (row) => <InstantDateTimeText at={row.createdAt} />,
    },
    {
      key: 'to',
      header: t('outbox.to'),
      render: (row) => <span className="tabular-nums">{row.toPhone}</span>,
    },
    {
      key: 'body',
      header: t('outbox.message'),
      // The text is stored in the farmer's language and is meant to be read in full and passed on as written.
      render: (row) => (
        <span className="block max-w-sm whitespace-normal break-words max-xl:text-left">{row.body}</span>
      ),
    },
    {
      key: 'action',
      header: '',
      render: (row) =>
        row.status === 'queued' ? (
          <span className="flex flex-wrap gap-2">
            <button
              disabled={mark.isPending}
              className="min-h-11 rounded-xl bg-brand-600 shadow-button transition hover:bg-brand-700 px-4 text-sm font-medium text-white disabled:opacity-60"
              onClick={() => void markAs(row.id, 'sent')}
            >
              {t('outbox.markSent')}
            </button>
            <button
              disabled={mark.isPending}
              className="min-h-11 rounded-xl border border-danger bg-surface px-4 text-sm font-medium text-danger disabled:opacity-60"
              onClick={() => void markAs(row.id, 'failed')}
            >
              {t('outbox.markFailed')}
            </button>
          </span>
        ) : (
          <StatusBadge
            label={t(`outbox.statuses.${row.status}`)}
            tone={row.status === 'sent' ? 'success' : 'danger'}
          />
        ),
    },
  ];

  return (
    <section>
      <PageHeader title={t('outbox.title')} icon={Mail} description={t('outbox.description')} />
      <div className="mb-4 md:max-w-xs">
        <SelectField
          label={t('outbox.status')}
          value={status}
          options={OUTBOX_STATUSES.map((value) => ({ value, label: t(`outbox.statuses.${value}`) }))}
          onChange={(event) =>
            setParams(event.target.value === 'queued' ? {} : { status: event.target.value })
          }
        />
      </div>
      {markError && (
        <p role="alert" className="mb-4 text-sm text-danger">
          {markError}
        </p>
      )}
      <DataTable
        dense
        columns={columns}
        rows={rows}
        isLoading={outbox.isPending}
        error={
          outbox.error
            ? outbox.error instanceof ApiError
              ? outbox.error.message
              : t('table.error')
            : undefined
        }
        onRetry={() => void outbox.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={t('outbox.empty')}
      />
      {outbox.hasNextPage && (
        <button
          disabled={outbox.isFetchingNextPage}
          className="mt-4 min-h-11 rounded-xl border border-line bg-surface transition hover:bg-brand-50 px-5 text-sm font-medium text-brand-700 disabled:opacity-60"
          onClick={() => void outbox.fetchNextPage()}
        >
          {outbox.isFetchingNextPage ? t('common.loading') : t('outbox.loadMore')}
        </button>
      )}
    </section>
  );
}
