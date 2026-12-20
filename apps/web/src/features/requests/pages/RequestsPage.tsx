// The request inbox: everyone who called, left a voice note or walked in and has not been called back yet.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardList } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { REQUEST_CHANNELS, REQUEST_STATUSES, type RequestItem } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { InstantDateTimeText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { SelectField } from '../../../components/common/SelectField';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { CallBackDialog } from '../components/CallBackDialog';
import { LogContactForm } from '../components/LogContactForm';
import { bookRequestPath, useRequests, type RequestFilters } from '../requests.api';

export function RequestsPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [calling, setCalling] = useState<RequestItem | null>(null);
  const status = REQUEST_STATUSES.find((value) => value === params.get('status')) ?? 'new';
  const channel = REQUEST_CHANNELS.find((value) => value === params.get('channel'));
  const page = Math.max(1, Number(params.get('page')) || 1);
  const filters: RequestFilters = { status, page, ...(channel ? { channel } : {}) };
  const requests = useRequests(filters);

  useEffect(() => {
    document.title = `${t('requests.title')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  function change(name: string, value: string | null) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(name, value);
      else next.delete(name);
      if (name !== 'page') next.delete('page');
      return next;
    });
  }

  const columns: DataColumn<RequestItem>[] = [
    {
      key: 'received',
      header: t('requests.received'),
      render: (row) => <InstantDateTimeText at={row.receivedAt} />,
    },
    {
      key: 'caller',
      header: t('requests.caller'),
      render: (row) => (
        <span className="grid">
          <span className="tabular-nums">{row.callerPhone}</span>
          <span className="text-xs text-muted">{row.farmerName ?? t('requests.newCaller')}</span>
        </span>
      ),
    },
    {
      key: 'channel',
      header: t('requests.channel'),
      render: (row) => <StatusBadge label={t(`requests.channels.${row.channel}`)} />,
    },
    {
      key: 'note',
      header: t('requests.detail'),
      render: (row) => (
        <span className="block max-w-64 whitespace-normal break-words max-xl:text-left">
          {[row.serviceName, row.note].filter(Boolean).join(' · ') || '—'}
        </span>
      ),
    },
    {
      key: 'action',
      header: '',
      render: (row) =>
        row.status === 'new' ? (
          <button
            className="min-h-11 rounded-xl border border-brand-600 bg-surface transition hover:bg-brand-50 px-4 text-sm font-medium text-brand-700"
            onClick={() => setCalling(row)}
          >
            {t('requests.callBack')}
          </button>
        ) : row.status === 'called_back' && row.farmerId !== null ? (
          <Link className={ui.primary} to={bookRequestPath(row.farmerId, row.id)}>
            {t('requests.bookNow')}
          </Link>
        ) : (
          <StatusBadge label={t(`requests.statuses.${row.status}`)} tone="success" />
        ),
    },
  ];

  const result = requests.data;
  return (
    <section>
      <PageHeader
        title={t('requests.title')}
        icon={ClipboardList}
        description={result ? t('requests.count', { count: result.total }) : undefined}
      />
      <LogContactForm />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 md:max-w-xl">
        <SelectField
          label={t('requests.status')}
          value={status}
          options={REQUEST_STATUSES.map((value) => ({ value, label: t(`requests.statuses.${value}`) }))}
          onChange={(event) => change('status', event.target.value === 'new' ? null : event.target.value)}
        />
        <SelectField
          label={t('requests.channel')}
          value={channel ?? ''}
          options={[
            { value: '', label: t('requests.allChannels') },
            ...REQUEST_CHANNELS.map((value) => ({ value, label: t(`requests.channels.${value}`) })),
          ]}
          onChange={(event) => change('channel', event.target.value || null)}
        />
      </div>
      <DataTable
        dense
        columns={columns}
        rows={result?.items ?? []}
        isLoading={requests.isPending}
        error={
          requests.error
            ? requests.error instanceof ApiError
              ? requests.error.message
              : t('table.error')
            : undefined
        }
        onRetry={() => void requests.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={t('requests.empty')}
      />
      {result && (
        <Pagination
          page={result.page}
          pages={result.pages}
          onPageChange={(next) => change('page', next > 1 ? String(next) : null)}
          previousLabel={t('common.previous')}
          nextLabel={t('common.next')}
          pageLabel={t('common.page', { current: result.page, total: result.pages })}
          navigationLabel={t('common.pagination')}
        />
      )}
      {calling && <CallBackDialog request={calling} onClose={() => setCalling(null)} />}
    </section>
  );
}
