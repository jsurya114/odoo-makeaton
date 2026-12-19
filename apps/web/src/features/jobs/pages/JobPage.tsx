// One job on the operator's phone. What it shows follows the stage: start, finish, photo and confirmation, then done.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, Clock, MapPin, Phone, Tractor } from 'lucide-react';
import { formatInstantTime } from '@dharti/shared';
import { MoneyText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { localizedName } from '../../../lib/localized';
import { ServiceIcon } from '../../../lib/machine-icons';
import { ui } from '../../../lib/ui';
import { EvidenceSection } from '../components/EvidenceSection';
import { FieldCashForm } from '../components/FieldCashForm';
import { FinishJobForm } from '../components/FinishJobForm';
import { FuelForm } from '../components/FuelForm';
import { JobStageBadge } from '../components/JobStageBadge';
import { StartJobForm } from '../components/StartJobForm';
import { WHOLE_DAY, useJobCard, useJobs } from '../jobs.api';
import { finishTarget } from '../offline/finish-target';
import { draftStore } from '../offline/offline.db';
import { isNetworkError, useDrafts } from '../offline/use-offline';

export function JobPage() {
  const { t, i18n } = useTranslation();
  const bookingId = Number(useParams().bookingId);
  const [params] = useSearchParams();
  const date = params.get('date') ?? undefined;
  const jobs = useJobs({ date, page: 1, pageSize: WHOLE_DAY });
  const job = jobs.data?.items.find((item) => item.bookingId === bookingId);
  const card = useJobCard(job?.jobCardId ?? null);
  const draft = useDrafts().find((item) => item.bookingId === bookingId);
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
  // Work saved on the phone is shown as if it were already sent, with a note that it still has to go.
  const waitingOnPhone = draft !== undefined && !draft.failed;
  const startedOnPhone = waitingOnPhone && draft.start !== undefined && job.stage === 'not_started';
  const finishedOnPhone = waitingOnPhone && draft.finish !== undefined;
  const stage = job.stage;
  // A started job is finished against its card. The day carries the card id and start reading, so this works
  // without signal even if the job was never opened before.
  const finishOn =
    !draft?.failed && stage === 'working' && !finishedOnPhone ? finishTarget(job, cardData) : null;
  const cardUnreachable = card.isError && isNetworkError(card.error);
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

      {draft?.failed && (
        <div role="alert" className="grid gap-3 rounded-card bg-status-danger-bg p-4 text-sm text-danger">
          <p>{t('jobs.draftRefused', { message: draft.failed })}</p>
          <button
            type="button"
            className="min-h-11 w-fit rounded-lg border border-danger px-4 font-medium"
            onClick={() => void draftStore.remove(bookingId)}
          >
            {t('jobs.discard')}
          </button>
        </div>
      )}
      {waitingOnPhone && (
        <p role="status" className="rounded-lg bg-status-warning-bg p-3 text-sm font-medium text-warning">
          {t('jobs.waitingToSend')}
        </p>
      )}
      {!draft?.failed && stage === 'not_started' && !startedOnPhone && (
        <div className="rounded-card border border-line bg-surface shadow-card p-4">
          <StartJobForm job={job} />
        </div>
      )}
      {startedOnPhone && !finishedOnPhone && draft.start && (
        <div className="rounded-card border border-line bg-surface shadow-card p-4">
          <FinishJobForm job={job} hourMeterStart={draft.start.hourMeterStart} cardId={null} />
        </div>
      )}
      {finishedOnPhone && draft.finish && (
        <dl className="grid gap-2 rounded-card border border-line bg-surface shadow-card p-4 text-sm">
          <Row label={t('jobs.meterEnd')} value={draft.finish.hourMeterEnd} />
          <Row
            label={t('jobs.areaCovered')}
            value={t('jobs.acres', { acres: draft.finish.areaCoveredAcres })}
          />
        </dl>
      )}
      {job.jobCardId !== null && card.isLoading && !finishOn && (
        <p role="status" className="text-sm text-muted">
          {t('common.loading')}
        </p>
      )}
      {job.jobCardId !== null && card.isError && !(cardUnreachable && finishOn) && (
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
      {finishOn && (
        <div className="rounded-card border border-line bg-surface shadow-card p-4">
          <FinishJobForm job={job} hourMeterStart={finishOn.hourMeterStart} cardId={finishOn.cardId} />
        </div>
      )}
      {cardData && stage === 'finished' && (
        <>
          <Summary card={cardData} />
          <div className="rounded-card border border-line bg-surface shadow-card p-4">
            <EvidenceSection card={cardData} />
          </div>
        </>
      )}
      {cardData && stage === 'confirmed' && (
        <>
          <Summary card={cardData} />
          <p role="status" className="rounded-xl bg-status-success-bg p-3 text-sm font-medium text-brand-700">
            {t('jobs.confirmedText')}
          </p>
        </>
      )}
      {cardData && stage !== 'not_started' && (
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

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

/** What was recorded on the card, and, once the farmer confirms, what the bill will count. */
function Summary({ card }: { card: NonNullable<ReturnType<typeof useJobCard>['data']> }) {
  const { t } = useTranslation();
  return (
    <dl className="grid gap-2 rounded-card border border-line bg-surface shadow-card p-4 text-sm">
      <Row label={t('jobs.meterStart')} value={card.hourMeterStart} />
      {card.hourMeterEnd && <Row label={t('jobs.meterEnd')} value={card.hourMeterEnd} />}
      {card.areaCoveredAcres && (
        <Row label={t('jobs.areaCovered')} value={t('jobs.acres', { acres: card.areaCoveredAcres })} />
      )}
      {card.downtimeMinutes > 0 && (
        <Row
          label={t('jobs.stuckMinutes')}
          value={`${card.downtimeMinutes} · ${card.downtimeReason ?? ''}`}
        />
      )}
      {card.billableQuantity && (
        <div className="flex justify-between gap-4">
          <dt className="text-muted">{t('jobs.billable')}</dt>
          <dd className="text-right font-medium">
            {card.billableQuantity} {t(`jobs.units.${card.billingUnit}`)} ×{' '}
            <MoneyText amount={card.quotedRate} />
          </dd>
        </div>
      )}
    </dl>
  );
}
