// The operator's day: today's jobs as large cards for a phone, earliest first. Tap one to start, finish or confirm it.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import type { OperatorJob } from '@dharti/shared';
import { formatInstantTime } from '@dharti/shared';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { ApiError } from '../../../lib/api-client';
import { localizedName } from '../../../lib/localized';
import { todayInIndia } from '../../../lib/today';
import { JobStageBadge } from '../components/JobStageBadge';
import { UnsentNotice } from '../components/UnsentNotice';
import { JOBS_PAGE_SIZE, WHOLE_DAY, useJobs } from '../jobs.api';

export function JobsPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? undefined;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const jobs = useJobs({ date, page, pageSize: JOBS_PAGE_SIZE });
  // Reads the whole day once, which also saves it on the phone so the list and each job open without signal.
  useJobs({ date, page: 1, pageSize: WHOLE_DAY });

  useEffect(() => {
    document.title = `${t('jobs.title')} · ${t('app.name')}`;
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

  const result = jobs.data;
  return (
    <section className="mx-auto max-w-2xl">
      <PageHeader
        title={t('jobs.title')}
        description={result ? t('jobs.count', { count: result.total }) : undefined}
      />
      <UnsentNotice />
      <div className="mb-4 grid gap-2">
        <label className="text-sm font-medium" htmlFor="jobs-date">
          {t('jobs.day')}
        </label>
        <input
          id="jobs-date"
          type="date"
          value={date ?? todayInIndia()}
          onChange={(event) =>
            change('date', event.target.value === todayInIndia() ? null : event.target.value)
          }
          className="min-h-12 rounded-lg border border-line bg-surface px-4 text-base text-ink"
        />
      </div>
      {jobs.isPending && (
        <p role="status" className="rounded-card bg-surface p-6 text-sm text-muted">
          {t('common.loading')}
        </p>
      )}
      {jobs.error && (
        <div
          role="alert"
          className="grid justify-items-start gap-3 rounded-card bg-status-danger-bg p-6 text-sm text-danger"
        >
          <p>{jobs.error instanceof ApiError ? jobs.error.message : t('table.error')}</p>
          <button
            className="min-h-11 rounded-lg border border-danger px-4 font-medium"
            onClick={() => void jobs.refetch()}
          >
            {t('common.retry')}
          </button>
        </div>
      )}
      {result?.items.length === 0 && (
        <p className="rounded-card bg-surface p-6 text-sm text-muted">{t('jobs.empty')}</p>
      )}
      <ul className="grid gap-3">
        {result?.items.map((job) => (
          <li key={job.bookingId}>
            <JobRow job={job} date={date} language={i18n.resolvedLanguage} />
          </li>
        ))}
      </ul>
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

function JobRow({
  job,
  date,
  language,
}: {
  job: OperatorJob;
  date: string | undefined;
  language: string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <Link
      to={`/jobs/${job.bookingId}${date ? `?date=${date}` : ''}`}
      className="grid gap-2 rounded-card border border-line bg-surface p-4 active:bg-canvas"
    >
      <span className="flex items-start justify-between gap-3">
        <span className="text-lg font-semibold">{job.farmerName}</span>
        <JobStageBadge stage={job.stage} />
      </span>
      <span className="text-sm text-muted">
        {formatInstantTime(job.startsAt)} – {formatInstantTime(job.endsAt)} ·{' '}
        {localizedName(job.serviceName, job.serviceNameHi, language)}
      </span>
      <span className="text-sm">
        {localizedName(job.villageName, job.villageNameHi, language)} · {job.fieldLabel}
      </span>
      <span className="text-sm text-muted">{t('jobs.machine', { code: job.machineCode })}</span>
    </Link>
  );
}
