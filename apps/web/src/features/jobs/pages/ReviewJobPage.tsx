// One finished job for the office: what was recorded, the photos, and the farmer's answer given by phone or in
// person. Once confirmed, the same screen bills the job and records the payment.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router-dom';
import { MapPin, Phone } from 'lucide-react';
import { formatInstantTime } from '@dharti/shared';
import { PageHeader } from '../../../components/common/PageHeader';
import { localizedName } from '../../../lib/localized';
import { ui } from '../../../lib/ui';
import { BillPanel } from '../components/BillPanel';
import { ConfirmPanel } from '../components/ConfirmPanel';
import { JobStageBadge } from '../components/JobStageBadge';
import { JobSummary } from '../components/JobSummary';
import { PhotoGallery } from '../components/PhotoGallery';
import { WHOLE_DAY, useJobCard, useJobs } from '../jobs.api';

export function ReviewJobPage() {
  const { t, i18n } = useTranslation();
  const bookingId = Number(useParams().bookingId);
  const [params] = useSearchParams();
  const date = params.get('date') ?? undefined;
  const jobs = useJobs({ date, page: 1, pageSize: WHOLE_DAY });
  const job = jobs.data?.items.find((item) => item.bookingId === bookingId);
  const card = useJobCard(job?.jobCardId ?? null);
  const back = { to: `/review${date ? `?date=${date}` : ''}`, label: t('review.title') };

  useEffect(() => {
    document.title = `${t('review.job')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  if (jobs.isPending)
    return (
      <p role="status" className="p-6 text-sm text-muted">
        {t('common.loading')}
      </p>
    );
  if (!job || job.jobCardId === null)
    return (
      <section className="mx-auto max-w-2xl">
        <PageHeader title={t('jobs.notFound')} backTo={back} />
        <p className="rounded-card bg-surface p-6 text-sm text-muted">{t('review.notFoundText')}</p>
      </section>
    );

  const language = i18n.resolvedLanguage;
  const cardData = card.data;
  return (
    <section className="mx-auto grid max-w-2xl gap-6">
      <PageHeader title={t('review.job')} backTo={back} />
      <article className={`${ui.card} grid gap-4 p-5`}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold leading-tight">
            {localizedName(job.serviceName, job.serviceNameHi, language)}
          </h2>
          <JobStageBadge stage={job.stage} />
        </div>
        <p className="flex items-center gap-1.5 text-muted">
          <MapPin className="size-4" aria-hidden />
          {localizedName(job.villageName, job.villageNameHi, language)} · {job.fieldLabel} ·{' '}
          {t('jobs.acres', { acres: job.areaAcres })}
        </p>
        <p className="text-sm text-muted">
          {formatInstantTime(job.startsAt)} – {formatInstantTime(job.endsAt)} ·{' '}
          {t('jobs.machine', { code: job.machineCode })}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-lg font-bold">{job.farmerName}</span>
          <a
            href={`tel:${job.farmerPhone}`}
            aria-label={`${t('jobs.callFarmer')} ${job.farmerPhone}`}
            className={`${ui.secondary} border-brand-600 text-brand-700`}
          >
            <Phone className="size-4" aria-hidden />
            {t('jobs.callFarmer')}
          </a>
        </div>
      </article>

      {card.isPending && (
        <p role="status" className="text-sm text-muted">
          {t('common.loading')}
        </p>
      )}
      {card.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{t('common.error')}</p>
          <button type="button" className={ui.secondary} onClick={() => void card.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {cardData && (
        <>
          <JobSummary card={cardData} />
          <div className={`${ui.card} grid gap-4 p-4`}>
            <h2 className="text-lg font-bold">{t('review.photos')}</h2>
            <PhotoGallery cardId={cardData.id} />
          </div>
          {job.stage === 'working' && (
            <p className="rounded-card bg-surface p-4 text-sm text-muted">{t('review.notFinished')}</p>
          )}
          {job.stage === 'finished' && (
            <div className={`${ui.card} p-4`}>
              <ConfirmPanel card={cardData} hint={t('review.askFarmer')} />
            </div>
          )}
          {job.stage === 'confirmed' && (
            <div className={`${ui.card} p-4`}>
              <BillPanel card={cardData} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
