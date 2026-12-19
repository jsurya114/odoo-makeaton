// Office view of a day's jobs across all operators: which are finished and waiting for the farmer, which are
// confirmed, and which still need a bill. Open one to look at its photos and confirm for the farmer.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, ClipboardCheck } from 'lucide-react';
import { formatInstantTime, type OperatorJob } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { ApiError } from '../../../lib/api-client';
import { localizedName } from '../../../lib/localized';
import { todayInIndia } from '../../../lib/today';
import { JobStageBadge } from '../components/JobStageBadge';
import { JOBS_PAGE_SIZE, useJobs } from '../jobs.api';

type ReviewRow = OperatorJob & { id: number };

export function ReviewListPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? undefined;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const jobs = useJobs({ date, page, pageSize: JOBS_PAGE_SIZE });

  useEffect(() => {
    document.title = `${t('review.title')} · ${t('app.name')}`;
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

  const language = i18n.resolvedLanguage;
  const columns: DataColumn<ReviewRow>[] = [
    {
      key: 'farmer',
      header: t('jobs.farmer'),
      render: (row) => (
        <span className="grid gap-1">
          <span className="font-medium">{row.farmerName}</span>
          <span className="text-xs text-muted">{row.farmerPhone}</span>
        </span>
      ),
    },
    {
      key: 'work',
      header: t('jobs.service'),
      render: (row) => (
        <span className="grid gap-1">
          <span>{localizedName(row.serviceName, row.serviceNameHi, language)}</span>
          <span className="text-xs text-muted">
            {localizedName(row.villageName, row.villageNameHi, language)} · {row.fieldLabel}
          </span>
        </span>
      ),
    },
    {
      key: 'time',
      header: t('jobs.time'),
      render: (row) => `${formatInstantTime(row.startsAt)} – ${formatInstantTime(row.endsAt)}`,
    },
    { key: 'machine', header: t('jobs.machineLabel'), render: (row) => row.machineCode },
    { key: 'stage', header: t('review.stage'), render: (row) => <JobStageBadge stage={row.stage} /> },
    {
      key: 'open',
      header: '',
      render: (row) =>
        row.jobCardId === null ? null : (
          <Link
            className="inline-flex min-h-11 items-center font-medium text-brand-700"
            to={`/review/${row.bookingId}${date ? `?date=${date}` : ''}`}
            aria-label={t('review.openJob', { farmer: row.farmerName })}
          >
            {t('review.open')}
          </Link>
        ),
    },
  ];

  const result = jobs.data;
  return (
    <section>
      <PageHeader title={t('review.title')} icon={ClipboardCheck} description={t('review.description')} />
      <div className="mb-4 grid max-w-xs gap-2">
        <label className="flex items-center gap-2 text-sm font-semibold" htmlFor="review-date">
          <CalendarDays className="size-4 text-brand-600" aria-hidden />
          {t('jobs.day')}
        </label>
        <input
          id="review-date"
          type="date"
          value={date ?? todayInIndia()}
          onChange={(event) =>
            change('date', event.target.value === todayInIndia() ? null : event.target.value)
          }
          className="min-h-12 rounded-xl border border-line bg-surface px-4 text-base text-ink transition hover:border-brand-200 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100"
        />
      </div>
      <DataTable
        columns={columns}
        rows={result?.items.map((item) => ({ ...item, id: item.bookingId })) ?? []}
        isLoading={jobs.isPending}
        error={
          jobs.error ? (jobs.error instanceof ApiError ? jobs.error.message : t('table.error')) : undefined
        }
        onRetry={() => void jobs.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={t('jobs.empty')}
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
    </section>
  );
}
