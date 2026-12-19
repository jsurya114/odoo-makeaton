// One job on the operator's phone. What it shows follows the stage: start, finish, photo and confirmation, then done.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, Clock, MapPin, Phone, Tractor } from 'lucide-react';
import { formatInstantTime } from '@dharti/shared';
import { PageHeader } from '../../../components/common/PageHeader';
import { localizedName } from '../../../lib/localized';
import { ServiceIcon } from '../../../lib/machine-icons';
import { ui } from '../../../lib/ui';
import { EvidenceSection } from '../components/EvidenceSection';
import { FieldCashForm } from '../components/FieldCashForm';
import { FinishJobForm } from '../components/FinishJobForm';
import { FuelForm } from '../components/FuelForm';
import { JobStageBadge } from '../components/JobStageBadge';
import { JobSummary } from '../components/JobSummary';
import { StartJobForm } from '../components/StartJobForm';
import { WHOLE_DAY, useJobCard, useJobs } from '../jobs.api';

export function JobPage() {
  const { t, i18n } = useTranslation();
  const bookingId = Number(useParams().bookingId);
  const [params] = useSearchParams();
  const date = params.get('date') ?? undefined;
  const jobs = useJobs({ date, page: 1, pageSize: WHOLE_DAY });
  const job = jobs.data?.items.find((item) => item.bookingId === bookingId);
  const card = useJobCard(job?.jobCardId ?? null);
  const back = { to: `/jobs${date ? `?date=${date}` : ''}`, label: t('jobs.title') };

  useEffect(() => {
    document.title = `${t('jobs.job')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  if (jobs.isPending)
    return (
      <p role="status" className="p-6 text-sm text-muted">
        {t('common.loading')}
      </p>
    );
  // A failed load is not a missing job: the operator may just have no signal, so offer a retry.
  if (jobs.isError && !job)
    return (
      <section className="mx-auto max-w-2xl">
        <PageHeader title={t('jobs.job')} backTo={back} />
        <div role="alert" className="grid justify-items-start gap-3 rounded-card bg-surface p-6 text-sm">
          <p className="text-danger">{t('common.error')}</p>
          <button
            type="button"
            className="min-h-11 rounded-xl border border-line bg-surface transition hover:bg-brand-50 px-4 font-medium"
            onClick={() => void jobs.refetch()}
          >
            {t('common.retry')}
          </button>
        </div>
      </section>
    );
  if (!job)
    return (
      <section className="mx-auto max-w-2xl">
        <PageHeader title={t('jobs.notFound')} backTo={back} />
        <p className="rounded-card bg-surface p-6 text-sm text-muted">{t('jobs.notFoundText')}</p>
      </section>
    );

  const language = i18n.resolvedLanguage;
  const cardData = card.data;
  return (
    <section className="mx-auto grid max-w-2xl gap-6">
      <Link
        className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-brand-700"
        to={back.to}
      >
        <ChevronLeft className="size-4" aria-hidden />
        {back.label}
      </Link>
      <article className={`${ui.card} grid animate-rise gap-5 p-5`}>
        <div className="flex items-start gap-4">
          <span className={`${ui.iconTile} size-16 bg-brand-50 text-brand-700`}>
            <ServiceIcon service={job.serviceName} className="size-8" />
          </span>
          <div className="grid min-w-0 flex-1 gap-1">
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-2xl font-bold leading-tight">
                {localizedName(job.serviceName, job.serviceNameHi, language)}
              </h1>
              <JobStageBadge stage={job.stage} />
            </div>
            <p className="flex items-center gap-1.5 text-muted">
              <MapPin className="size-4" aria-hidden />
              {localizedName(job.villageName, job.villageNameHi, language)} · {job.fieldLabel} ·{' '}
              {t('jobs.acres', { acres: job.areaAcres })}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-4">
          <div className="grid">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">
              {t('jobs.farmer')}
            </span>
            <span className="text-lg font-bold">{job.farmerName}</span>
          </div>
          <a
            href={`tel:${job.farmerPhone}`}
            aria-label={`${t('jobs.callFarmer')} ${job.farmerPhone}`}
            className={`${ui.secondary} min-h-12 border-brand-600 px-5 text-base text-brand-700`}
          >
            <Phone className="size-5" aria-hidden />
            {t('jobs.callFarmer')}
          </a>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-canvas p-3">
            <dt className="flex items-center gap-1.5 text-muted">
              <Clock className="size-4" aria-hidden />
              {t('jobs.time')}
            </dt>
            <dd className="mt-1 font-semibold">
              {formatInstantTime(job.startsAt)} – {formatInstantTime(job.endsAt)}
            </dd>
          </div>
          <div className="rounded-2xl bg-canvas p-3">
            <dt className="flex items-center gap-1.5 text-muted">
              <Tractor className="size-4" aria-hidden />
              {t('jobs.machineLabel')}
            </dt>
            <dd className="mt-1 font-semibold">{job.machineCode}</dd>
          </div>
        </dl>
      </article>

      {job.stage === 'not_started' && (
        <div className="rounded-card border border-line bg-surface shadow-card p-4">
          <StartJobForm job={job} />
        </div>
      )}
      {job.jobCardId !== null && card.isPending && (
        <p role="status" className="text-sm text-muted">
          {t('common.loading')}
        </p>
      )}
      {job.jobCardId !== null && card.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{t('common.error')}</p>
          <button
            type="button"
            className="min-h-11 rounded-xl border border-line bg-surface transition hover:bg-brand-50 px-4 font-medium text-ink"
            onClick={() => void card.refetch()}
          >
            {t('common.retry')}
          </button>
        </div>
      )}
      {cardData && job.stage === 'working' && (
        <div className="rounded-card border border-line bg-surface shadow-card p-4">
          <FinishJobForm job={job} card={cardData} />
        </div>
      )}
      {cardData && job.stage === 'finished' && (
        <>
          <JobSummary card={cardData} />
          <div className="rounded-card border border-line bg-surface shadow-card p-4">
            <EvidenceSection card={cardData} doneTo={back.to} />
          </div>
        </>
      )}
      {cardData && job.stage === 'confirmed' && (
        <>
          <JobSummary card={cardData} />
          <p role="status" className="rounded-xl bg-status-success-bg p-3 text-sm font-medium text-brand-700">
            {t('jobs.confirmedText')}
          </p>
        </>
      )}
      {cardData && job.stage !== 'not_started' && (
        <>
          <div className="rounded-card border border-line bg-surface shadow-card p-4">
            <FieldCashForm card={cardData} />
          </div>
          <div className="rounded-card border border-line bg-surface shadow-card p-4">
            <FuelForm card={cardData} />
          </div>
        </>
      )}
    </section>
  );
}
