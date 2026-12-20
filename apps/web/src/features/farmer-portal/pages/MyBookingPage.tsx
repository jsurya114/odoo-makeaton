// One booking for the farmer: when the machine comes and who drives it, then the photos of the finished field with
// the farmer's own answer, which the bill waits for.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { CircleCheck, Phone, Tractor } from 'lucide-react';
import { MoneyText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { ConfirmPanel } from '../../jobs/components/ConfirmPanel';
import { JobSummary } from '../../jobs/components/JobSummary';
import { PhotoGallery } from '../../jobs/components/PhotoGallery';
import { useJobCard } from '../../jobs/jobs.api';
import { MyBill } from '../../payment-claims/components/MyBill';
import { BookingDetails } from '../components/BookingDetails';
import { useMyBooking } from '../portal.api';

export function MyBookingPage() {
  const { t, i18n } = useTranslation();
  const query = useMyBooking(Number(useParams().id));
  const booking = query.data;
  const card = useJobCard(booking?.jobCardId ?? null);
  const back = { to: '/my', label: t('navigation.myBookings') };

  useEffect(() => {
    document.title = `${t('portal.booking')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  if (query.isPending)
    return (
      <p role="status" className="p-6 text-sm text-muted">
        {t('common.loading')}
      </p>
    );
  if (!booking) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <section className="mx-auto max-w-2xl">
        <PageHeader title={t(notFound ? 'portal.notFound' : 'portal.booking')} backTo={back} />
        {!notFound && (
          <div role="alert" className="grid justify-items-start gap-3 text-sm text-danger">
            <p>{t('common.error')}</p>
            <button type="button" className={ui.secondary} onClick={() => void query.refetch()}>
              {t('common.retry')}
            </button>
          </div>
        )}
      </section>
    );
  }

  const finished = ['to_confirm', 'disputed', 'confirmed'].includes(booking.stage);
  return (
    <section className="mx-auto grid max-w-2xl gap-6">
      <PageHeader title={t('portal.booking')} backTo={back} />
      <article className={`${ui.card} grid gap-4 p-5`}>
        <BookingDetails booking={booking} />
        <p className="text-sm text-muted">
          {t('portal.rate')} <MoneyText amount={booking.quotedRate} /> /{' '}
          {t(`portal.perUnit.${booking.billingUnit}`)}
        </p>
        {booking.machineCodes.length > 0 && (
          <p className="flex items-center gap-1.5 text-sm">
            <Tractor className="size-4 text-brand-600" aria-hidden />
            {t('jobs.machine', { code: booking.machineCodes.join(' + ') })}
          </p>
        )}
        {booking.operatorName && booking.operatorPhone && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <span>
              <span className="block text-sm text-muted">{t('portal.operator')}</span>
              <span className="text-lg font-bold">{booking.operatorName}</span>
            </span>
            <a href={`tel:${booking.operatorPhone}`} className={ui.secondary}>
              <Phone className="size-4" aria-hidden />
              {t('portal.callOperator')}
            </a>
          </div>
        )}
      </article>

      {finished && card.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{t('common.error')}</p>
          <button type="button" className={ui.secondary} onClick={() => void card.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {finished && card.data && (
        <>
          <JobSummary card={card.data} />
          <div className={`${ui.card} grid gap-4 p-4`}>
            <h2 className="text-lg font-bold">{t('portal.photos')}</h2>
            <PhotoGallery cardId={card.data.id} />
          </div>
          {booking.stage === 'confirmed' ? (
            <>
              <p className="flex items-center gap-2 rounded-card bg-brand-50 p-4 font-medium text-brand-800">
                <CircleCheck className="size-5" aria-hidden />
                {t('portal.confirmed')}
              </p>
              {card.data.invoiceId === null ? (
                <p className="text-sm text-muted">{t('pay.notBilled')}</p>
              ) : (
                <MyBill invoiceId={card.data.invoiceId} />
              )}
            </>
          ) : (
            <div className={`${ui.card} p-4`}>
              <ConfirmPanel card={card.data} hint={t('portal.confirmHint')} asFarmer />
            </div>
          )}
        </>
      )}
    </section>
  );
}
