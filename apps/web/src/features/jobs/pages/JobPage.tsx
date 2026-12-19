// One job on the operator's phone. What it shows follows the stage: start, finish, photo and confirmation, then done.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router-dom';
import { formatInstantTime } from '@dharti/shared';
import { MoneyText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { localizedName } from '../../../lib/localized';
import { EvidenceSection } from '../components/EvidenceSection';
import { FieldCashForm } from '../components/FieldCashForm';
import { FinishJobForm } from '../components/FinishJobForm';
import { FuelForm } from '../components/FuelForm';
import { JobStageBadge } from '../components/JobStageBadge';
import { StartJobForm } from '../components/StartJobForm';
import { WHOLE_DAY, useJobCard, useJobs } from '../jobs.api';
import { draftStore } from '../offline/offline.db';
import { useDrafts } from '../offline/use-offline';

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
            className="min-h-11 rounded-lg border border-line px-4 font-medium"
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
  return (
    <section className="mx-auto grid max-w-2xl gap-6">
      <PageHeader title={job.farmerName} backTo={back} action={<JobStageBadge stage={job.stage} />} />
      <dl className="grid gap-2 rounded-card border border-line bg-surface p-4 text-sm">
        <Row
          label={t('jobs.time')}
          value={`${formatInstantTime(job.startsAt)} – ${formatInstantTime(job.endsAt)}`}
        />
        <Row label={t('jobs.service')} value={localizedName(job.serviceName, job.serviceNameHi, language)} />
        <Row
          label={t('jobs.field')}
          value={`${localizedName(job.villageName, job.villageNameHi, language)} · ${job.fieldLabel} · ${t('jobs.acres', { acres: job.areaAcres })}`}
        />
        <Row label={t('jobs.machineLabel')} value={job.machineCode} />
        <div className="flex justify-between gap-4">
          <dt className="text-muted">{t('jobs.phone')}</dt>
          <dd>
            <a className="tabular-nums font-medium text-brand-700" href={`tel:${job.farmerPhone}`}>
              {job.farmerPhone}
            </a>
          </dd>
        </div>
      </dl>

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
        <div className="rounded-card border border-line bg-surface p-4">
          <StartJobForm job={job} />
        </div>
      )}
      {startedOnPhone && !finishedOnPhone && draft.start && (
        <div className="rounded-card border border-line bg-surface p-4">
          <FinishJobForm job={job} hourMeterStart={draft.start.hourMeterStart} cardId={null} />
        </div>
      )}
      {finishedOnPhone && draft.finish && (
        <dl className="grid gap-2 rounded-card border border-line bg-surface p-4 text-sm">
          <Row label={t('jobs.meterEnd')} value={draft.finish.hourMeterEnd} />
          <Row
            label={t('jobs.areaCovered')}
            value={t('jobs.acres', { acres: draft.finish.areaCoveredAcres })}
          />
        </dl>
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
            className="min-h-11 rounded-lg border border-line px-4 font-medium text-ink"
            onClick={() => void card.refetch()}
          >
            {t('common.retry')}
          </button>
        </div>
      )}
      {cardData && !draft?.failed && stage === 'working' && !finishedOnPhone && (
        <div className="rounded-card border border-line bg-surface p-4">
          <FinishJobForm job={job} hourMeterStart={cardData.hourMeterStart} cardId={cardData.id} />
        </div>
      )}
      {cardData && stage === 'finished' && (
        <>
          <Summary card={cardData} />
          <div className="rounded-card border border-line bg-surface p-4">
            <EvidenceSection card={cardData} />
          </div>
        </>
      )}
      {cardData && stage === 'confirmed' && (
        <>
          <Summary card={cardData} />
          <p role="status" className="rounded-lg bg-status-success-bg p-3 text-sm font-medium text-brand-700">
            {t('jobs.confirmedText')}
          </p>
        </>
      )}
      {cardData && stage !== 'not_started' && (
        <>
          <div className="rounded-card border border-line bg-surface p-4">
            <FieldCashForm card={cardData} />
          </div>
          <div className="rounded-card border border-line bg-surface p-4">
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
    <dl className="grid gap-2 rounded-card border border-line bg-surface p-4 text-sm">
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
