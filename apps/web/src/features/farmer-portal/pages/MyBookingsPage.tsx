// The farmer's home: what they owe, and their bookings with the ones waiting for their answer first.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ChevronRight, Plus } from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { ApiError } from '../../../lib/api-client';
import { partOfDay, ui } from '../../../lib/ui';
import { KhataCard } from '../../farmers/components/KhataCard';
import { useFarmer } from '../../farmers/farmers.api';
import { BookingDetails } from '../components/BookingDetails';
import { useMyBookings } from '../portal.api';

export function MyBookingsPage() {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const profile = useFarmer('me');
  const bookings = useMyBookings(page);
  const firstName = profile.data?.fullName.split(' ')[0];
  const greeting = t(`home.greeting.${partOfDay()}`);
  const result = bookings.data;

  useEffect(() => {
    document.title = `${t('navigation.myBookings')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  return (
    <section className="mx-auto grid max-w-3xl gap-6">
      <PageHeader
        title={firstName ? `${greeting}, ${firstName}` : greeting}
        description={result ? t('portal.count', { count: result.total }) : undefined}
        action={
          <Link to="/my/book" className={`${ui.primary} min-h-12`}>
            <Plus className="size-5" aria-hidden />
            {t('portal.book')}
          </Link>
        }
      />
      {profile.data && <KhataCard khata={profile.data.khata} />}
      {bookings.isPending && (
        <p role="status" className={`${ui.card} p-6 text-sm text-muted`}>
          {t('common.loading')}
        </p>
      )}
      {bookings.error && (
        <div role="alert" className={`${ui.card} grid justify-items-start gap-3 p-6 text-sm text-danger`}>
          <p>{bookings.error instanceof ApiError ? bookings.error.message : t('common.error')}</p>
          <button type="button" className={ui.secondary} onClick={() => void bookings.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {result?.items.length === 0 && (
        <p className={`${ui.card} p-6 text-sm text-muted`}>{t('portal.empty')}</p>
      )}
      {result && result.items.length > 0 && (
        <ul className="grid gap-3">
          {result.items.map((booking) => (
            <li key={booking.id}>
              <Link
                to={`/my/bookings/${booking.id}`}
                className={`${ui.card} flex items-center gap-3 p-5 no-underline transition hover:border-brand-200 hover:shadow-lift`}
              >
                <span className="min-w-0 flex-1">
                  <BookingDetails booking={booking} />
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {result && (
        <Pagination
          page={result.page}
          pages={result.pages}
          onPageChange={setPage}
          previousLabel={t('common.previous')}
          nextLabel={t('common.next')}
          pageLabel={t('common.page', { current: result.page, total: result.pages })}
          navigationLabel={t('common.pagination')}
        />
      )}
    </section>
  );
}
