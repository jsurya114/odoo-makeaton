// A farmer's recent bookings and the tools they have out, as two short lists.
import { useTranslation } from 'react-i18next';
import type { FarmerProfile } from '@dharti/shared';
import { DateText, InstantDateText } from '../../../components/common/FormattedValue';
import { StatusBadge, type StatusTone } from '../../../components/common/StatusBadge';

const STATUS_TONES: Record<string, StatusTone> = {
  completed: 'success',
  scheduled: 'warning',
  in_progress: 'warning',
  cancelled: 'neutral',
};

export function FarmerActivity({ profile }: { profile: FarmerProfile }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section
        aria-labelledby="bookings-title"
        className="rounded-card border border-line bg-surface shadow-card p-6"
      >
        <h2 id="bookings-title" className="mb-4 text-lg font-bold">
          {t('farmers.bookings', { count: profile.bookings.total })}
        </h2>
        {profile.bookings.recent.length === 0 ? (
          <p className="text-sm text-muted">{t('farmers.noBookings')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {profile.bookings.recent.map((booking) => (
              <li key={booking.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-medium">{booking.serviceName}</p>
                  <p className="text-muted">
                    <DateText date={booking.preferredDate} />
                    {' · '}
                    {booking.fieldLabel ?? t('farmers.takeHome')}
                  </p>
                </div>
                <StatusBadge
                  label={t(`bookingStatus.${booking.status}`, { defaultValue: booking.status })}
                  tone={STATUS_TONES[booking.status] ?? 'neutral'}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section
        aria-labelledby="tools-title"
        className="rounded-card border border-line bg-surface shadow-card p-6"
      >
        <h2 id="tools-title" className="mb-4 text-lg font-bold">
          {t('farmers.toolsOut')}
        </h2>
        {profile.toolsOut.length === 0 ? (
          <p className="text-sm text-muted">{t('farmers.noTools')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {profile.toolsOut.map((tool) => (
              <li key={tool.checkoutId} className="py-3 text-sm">
                <p className="font-medium">{tool.toolCode}</p>
                {tool.dueBackAt && (
                  <p className="text-muted">
                    {t('farmers.dueBack')} <InstantDateText at={tool.dueBackAt} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
