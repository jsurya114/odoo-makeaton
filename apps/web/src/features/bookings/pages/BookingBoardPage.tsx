// Booking board (issue #9): the day's machines on a grid, the waiting list below, live from the server events.
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { todayInIst } from '@dharti/shared';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { ToastProvider } from '../../../components/common/Toast';
import { useLiveBoard, useSchedule } from '../bookings.api';
import { BookingForm } from '../components/BookingForm';
import { DayGrid } from '../components/DayGrid';
import { QueueTable } from '../components/QueueTable';

function shiftDate(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

const BUTTON = 'min-h-11 rounded-lg border border-line px-4 text-sm';

export function BookingBoardPage() {
  return (
    <ToastProvider>
      <BookingBoard />
    </ToastProvider>
  );
}

function BookingBoard() {
  const { t } = useTranslation();
  const [date, setDate] = useState(() => todayInIst());
  const [live, setLive] = useState(false);
  const [booking, setBooking] = useState(false);
  const schedule = useSchedule(date);
  useLiveBoard(useCallback((connected: boolean) => setLive(connected), []));

  return (
    <div className="grid gap-8">
      <section className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{t('board.title')}</h1>
          <div className="flex items-center gap-3">
            <StatusBadge
              tone={live ? 'success' : 'neutral'}
              label={live ? t('board.live') : t('board.offline')}
            />
            <button
              type="button"
              className="min-h-11 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white"
              onClick={() => setBooking((open) => !open)}
              aria-expanded={booking}
            >
              {t('board.newBooking')}
            </button>
          </div>
        </div>
        {booking && <BookingForm key={date} date={date} onDone={() => setBooking(false)} />}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={BUTTON}
            onClick={() => setDate((current) => shiftDate(current, -1))}
          >
            {t('board.previousDay')}
          </button>
          <label className="flex items-center gap-2 text-sm">
            <span className="sr-only">{t('board.date')}</span>
            <input
              type="date"
              value={date}
              onChange={(event) => event.target.value && setDate(event.target.value)}
              className="min-h-11 rounded-lg border border-line bg-surface px-3"
            />
          </label>
          <button
            type="button"
            className={BUTTON}
            onClick={() => setDate((current) => shiftDate(current, 1))}
          >
            {t('board.nextDay')}
          </button>
          <button type="button" className={BUTTON} onClick={() => setDate(todayInIst())}>
            {t('board.today')}
          </button>
        </div>
        {schedule.isPending ? (
          <p role="status" className="text-sm text-muted">
            {t('common.loading')}
          </p>
        ) : schedule.error ? (
          <div role="alert" className="grid justify-items-start gap-3 text-sm">
            <p className="text-danger">{t('common.error')}</p>
            <button type="button" className={BUTTON} onClick={() => void schedule.refetch()}>
              {t('common.retry')}
            </button>
          </div>
        ) : (
          <DayGrid schedule={schedule.data} />
        )}
      </section>
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">{t('board.queue.title')}</h2>
        <p className="text-sm text-muted">{t('board.queue.hint')}</p>
        <QueueTable />
      </section>
    </div>
  );
}
