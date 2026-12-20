// The operator's day: today's jobs as large cards for a phone, earliest first. Tap one to start, finish or confirm it.
import { useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronRight, Clock, MapPin, Phone, WifiOff } from 'lucide-react';
import type { OperatorJob } from '@dharti/shared';
import { formatInstantTime } from '@dharti/shared';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { ApiError } from '../../../lib/api-client';
import { localizedName } from '../../../lib/localized';
import { ServiceIcon } from '../../../lib/machine-icons';
import { longDate, partOfDay, ui } from '../../../lib/ui';
import { useCurrentUser } from '../../auth/auth.api';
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
  const { data: session } = useCurrentUser();
  const firstName = session?.user.fullName?.split(' ')[0];
  const greeting = t(`home.greeting.${partOfDay()}`);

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
      <header className="mb-5 grid animate-rise gap-1">
        <p className="text-2xl font-bold tracking-tight sm:text-3xl">
          {firstName ? `${greeting}, ${firstName}` : greeting}
        </p>
        <p className="text-sm text-muted">{longDate(i18n.resolvedLanguage)}</p>
      </header>
      <OfflineNotice />
      <PageHeader
        title={t('jobs.title')}
        description={result ? t('jobs.count', { count: result.total }) : undefined}
      />
      <UnsentNotice />
      <div className="mb-4 grid gap-2">
        <label className="flex items-center gap-2 text-sm font-semibold" htmlFor="jobs-date">
          <CalendarDays className="size-4 text-brand-600" aria-hidden />
          {t('jobs.day')}
        </label>
        <input
          id="jobs-date"
          type="date"
          value={date ?? todayInIndia()}
          onChange={(event) =>
            change('date', event.target.value === todayInIndia() ? null : event.target.value)
          }
          className="min-h-12 rounded-xl border border-line bg-surface px-4 transition hover:border-brand-200 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 text-base text-ink"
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
          className="grid justify-items-start gap-3 rounded-card border border-red-100 bg-status-danger-bg p-6 text-sm text-danger"
        >
          <p>{jobs.error instanceof ApiError ? jobs.error.message : t('table.error')}</p>
          <button
            className="min-h-11 rounded-xl border border-danger bg-surface px-4 font-medium"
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
    <article className={`${ui.card} grid gap-4 p-4 transition hover:shadow-lift sm:p-5`}>
      <Link
        to={`/jobs/${job.bookingId}${date ? `?date=${date}` : ''}`}
        className="flex items-start gap-4 no-underline"
      >
        <span className={`${ui.iconTile} size-14 bg-brand-50 text-brand-700`}>
          <ServiceIcon service={job.serviceName} className="size-7" />
        </span>
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="flex flex-col items-start gap-1.5 sm:flex-row sm:justify-between sm:gap-3">
            <span className="text-lg font-bold leading-tight text-ink">
              {localizedName(job.serviceName, job.serviceNameHi, language)}
            </span>
            <JobStageBadge stage={job.stage} />
          </span>
          <span className="flex items-start gap-1.5 text-sm text-muted">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
            {localizedName(job.villageName, job.villageNameHi, language)} · {job.fieldLabel} ·{' '}
            {t('jobs.acres', { acres: job.areaAcres })}
          </span>
          <span className="flex items-start gap-1.5 text-sm font-medium text-ink">
            <Clock className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
            {formatInstantTime(job.startsAt)} – {formatInstantTime(job.endsAt)} ·{' '}
            {t('jobs.machine', { code: job.machineCode })}
          </span>
        </span>
        <ChevronRight className="mt-4 size-5 shrink-0 text-muted" aria-hidden />
      </Link>
      <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
        <span className="font-semibold">{job.farmerName}</span>
        <a href={`tel:${job.farmerPhone}`} className={`${ui.secondary} border-brand-600 text-brand-700`}>
          <Phone className="size-4" aria-hidden />
          {t('jobs.callFarmer')}
        </a>
      </div>
    </article>
  );
}

/** Shows when the phone has no signal, so the operator knows why nothing refreshes. */
function OfflineNotice() {
  const { t } = useTranslation();
  const online = useOnline();
  if (online) return null;
  return (
    <p
      role="status"
      className="mb-4 flex items-center gap-3 rounded-2xl border border-gold-100 bg-gold-50 p-4 text-sm font-semibold text-gold-700"
    >
      <WifiOff className="size-5" aria-hidden />
      {t('jobs.noSignal')}
    </p>
  );
}

function useOnline(): boolean {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener('online', notify);
      window.addEventListener('offline', notify);
      return () => {
        window.removeEventListener('online', notify);
        window.removeEventListener('offline', notify);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}
