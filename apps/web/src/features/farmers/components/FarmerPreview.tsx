// The side card on the farmer book: who the picked farmer is, what they owe, their fields and latest bookings.
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight, Languages, MapPin, Phone, Sprout } from 'lucide-react';
import { AreaText, DateText, MoneyText } from '../../../components/common/FormattedValue';
import { StatusBadge, type StatusTone } from '../../../components/common/StatusBadge';
import { localizedName } from '../../../lib/localized';
import { initials, ui } from '../../../lib/ui';
import { useFarmer, useFarmerFields } from '../farmers.api';

const STATUS_TONES: Record<string, StatusTone> = {
  completed: 'success',
  scheduled: 'accent',
  in_progress: 'warning',
  queued: 'neutral',
  cancelled: 'neutral',
};

export function FarmerPreview({ id }: { id: number }) {
  const { t, i18n } = useTranslation();
  const farmer = useFarmer(id);
  const fields = useFarmerFields(id, 1);
  const profile = farmer.data;

  if (farmer.isPending)
    return (
      <aside className={`${ui.card} grid gap-4 p-6`} aria-busy="true">
        <span className="size-20 animate-pulse rounded-full bg-canvas" />
        <span className="h-6 w-40 animate-pulse rounded bg-canvas" />
        <span className="h-24 animate-pulse rounded-xl bg-canvas" />
      </aside>
    );
  if (!profile) return null;
  const due = Number(profile.khata.balanceDue) > 0;

  return (
    <aside aria-label={profile.fullName} className={`${ui.card} sticky top-24 grid animate-fade gap-5 p-6`}>
      <div className="flex items-center gap-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-50 to-brand-100 text-xl font-bold text-brand-700 ring-4 ring-brand-50">
          {initials(profile.fullName)}
        </span>
        <div className="grid min-w-0">
          <p className="truncate text-xl font-bold">{profile.fullName}</p>
          <p className="flex items-center gap-1 text-sm text-muted">
            <MapPin className="size-4" aria-hidden />
            {localizedName(profile.villageName, profile.villageNameHi, i18n.resolvedLanguage)}
          </p>
        </div>
      </div>

      <dl className="grid gap-3 border-y border-line py-4 text-sm">
        <div className="flex items-center gap-3">
          <dt className="sr-only">{t('farmers.phone')}</dt>
          <Phone className="size-4 text-brand-600" aria-hidden />
          <dd>
            <a
              href={`tel:${profile.phone}`}
              className="font-medium tabular-nums text-ink hover:text-brand-700"
            >
              {profile.phone}
            </a>
          </dd>
        </div>
        <div className="flex items-center gap-3">
          <dt className="sr-only">{t('farmers.language')}</dt>
          <Languages className="size-4 text-brand-600" aria-hidden />
          <dd>{profile.preferredLanguage === 'hi' ? 'हिंदी' : 'English'}</dd>
        </div>
      </dl>

      <div className={`rounded-2xl p-4 ${due ? 'bg-gold-50' : 'bg-brand-50'}`}>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t('farmers.due')}</p>
        <p className={`mt-1 text-2xl font-bold tabular-nums ${due ? 'text-gold-700' : 'text-brand-700'}`}>
          <MoneyText amount={profile.khata.balanceDue} />
        </p>
      </div>

      <section>
        <h3 className="mb-2 rounded-xl bg-canvas px-3 py-2 text-sm font-bold">
          {t('fields.title', { count: profile.fieldCount })}
        </h3>
        {(fields.data?.items.length ?? 0) === 0 ? (
          <p className="px-3 text-sm text-muted">{t('fields.empty')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {fields.data!.items.slice(0, 4).map((field) => (
              <li key={field.id} className="flex items-center gap-3 px-1 py-2.5 text-sm">
                <Sprout className="size-4 text-brand-600" aria-hidden />
                <span className="flex-1 font-medium">{field.label}</span>
                <span className="tabular-nums text-muted">
                  <AreaText acres={field.areaAcres} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-2 rounded-xl bg-canvas px-3 py-2 text-sm font-bold">
          {t('farmers.bookings', { count: profile.bookings.total })}
        </h3>
        {profile.bookings.recent.length === 0 ? (
          <p className="px-3 text-sm text-muted">{t('farmers.noBookings')}</p>
        ) : (
          <ol className="relative ml-2 grid gap-3 border-l-2 border-brand-100 pl-5">
            {profile.bookings.recent.slice(0, 4).map((booking) => (
              <li key={booking.id} className="relative flex items-center justify-between gap-2 text-sm">
                <span
                  aria-hidden="true"
                  className={`absolute -left-[27px] size-3 rounded-full ring-4 ring-surface ${booking.status === 'completed' ? 'bg-brand-600' : 'bg-gold'}`}
                />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{booking.serviceName}</span>
                  <span className="text-xs text-muted">
                    <DateText date={booking.preferredDate} />
                  </span>
                </span>
                <StatusBadge
                  label={t(`bookingStatus.${booking.status}`, { defaultValue: booking.status })}
                  tone={STATUS_TONES[booking.status] ?? 'neutral'}
                />
              </li>
            ))}
          </ol>
        )}
      </section>

      <Link to={`/farmers/${profile.id}`} className={ui.primary}>
        {t('farmers.openProfile')}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </aside>
  );
}
