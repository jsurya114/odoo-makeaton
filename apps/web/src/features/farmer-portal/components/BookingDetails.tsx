// What a booking is and where it stands: the same block on the list card and on the booking's own page.
import { useTranslation } from 'react-i18next';
import { CalendarDays, Clock, ListOrdered, MapPin } from 'lucide-react';
import { formatInstantTime, type PortalBooking, type PortalStage } from '@dharti/shared';
import { DateText, InstantDateText } from '../../../components/common/FormattedValue';
import { StatusBadge, type StatusTone } from '../../../components/common/StatusBadge';
import { localizedName } from '../../../lib/localized';

const TONES: Record<PortalStage, StatusTone> = {
  queued: 'neutral',
  scheduled: 'accent',
  working: 'accent',
  to_confirm: 'warning',
  disputed: 'danger',
  confirmed: 'success',
  cancelled: 'neutral',
};

export function BookingDetails({ booking }: { booking: PortalBooking }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="grid gap-2 text-sm text-muted">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-bold leading-tight text-ink">
          {localizedName(booking.serviceName, booking.serviceNameHi, i18n.resolvedLanguage)}
        </h2>
        <StatusBadge label={t(`portal.stages.${booking.stage}`)} tone={TONES[booking.stage]} dot />
      </div>
      {booking.fieldLabel && (
        <p className="flex items-center gap-1.5">
          <MapPin className="size-4 shrink-0" aria-hidden />
          {booking.fieldLabel}
          {booking.areaAcres && ` · ${t('jobs.acres', { acres: booking.areaAcres })}`}
        </p>
      )}
      {booking.startsAt && booking.endsAt ? (
        <p className="flex items-center gap-1.5">
          <Clock className="size-4 shrink-0" aria-hidden />
          <span>
            <InstantDateText at={booking.startsAt} /> · {formatInstantTime(booking.startsAt)} –{' '}
            {formatInstantTime(booking.endsAt)}
          </span>
        </p>
      ) : (
        <p className="flex items-center gap-1.5">
          <CalendarDays className="size-4 shrink-0" aria-hidden />
          <span>
            {t('portal.wantedOn')} <DateText date={booking.preferredDate} />
          </span>
        </p>
      )}
      {booking.queuePosition !== null && (
        <p className="flex items-center gap-1.5 font-medium text-ink">
          <ListOrdered className="size-4 shrink-0" aria-hidden />
          {t('portal.queuePosition', { position: booking.queuePosition })}
        </p>
      )}
      {booking.cancelReason && <p>{t('portal.cancelled', { reason: booking.cancelReason })}</p>}
    </div>
  );
}
