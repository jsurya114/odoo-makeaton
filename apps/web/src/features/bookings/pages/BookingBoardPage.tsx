// Booking board (issue #9): the day's machines on a grid, the waiting list below, live from the server events.
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Hourglass,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import { todayInIst } from '@dharti/shared';
import { Drawer } from '../../../components/common/Drawer';
import { PageHeader } from '../../../components/common/PageHeader';
import { ui } from '../../../lib/ui';
import { useLiveBoard, useSchedule } from '../bookings.api';
import { BookingActions, type BoardBooking } from '../components/BookingActions';
import { BookingForm } from '../components/BookingForm';
import { BreakdownForm } from '../components/BreakdownForm';
import { DayGrid, GridLegend } from '../components/DayGrid';
import { LeaveForm } from '../components/LeaveForm';
import { QueueTable } from '../components/QueueTable';
import { SlotOffers } from '../components/SlotOffers';

/** What the side panel shows, besides the new booking form. */
type Panel = { kind: 'booking'; booking: BoardBooking } | { kind: 'leave' } | { kind: 'breakdown' };

function shiftDate(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

function dayLabel(date: string, language: string | undefined): string {
  return new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

export function BookingBoardPage() {
  const { t, i18n } = useTranslation();
  const [date, setDate] = useState(() => todayInIst());
  const [live, setLive] = useState(false);
  // "Book now" in the request inbox opens the form for that caller: /bookings?farmer=12&request=34.
  const [params, setParams] = useSearchParams();
  const farmerId = Number(params.get('farmer')) || 0;
  const requestId = Number(params.get('request')) || 0;
  const [booking, setBooking] = useState(farmerId > 0);
  const schedule = useSchedule(date);
  useLiveBoard(useCallback((connected: boolean) => setLive(connected), []));
  const closeForm = useCallback(() => {
    setBooking(false);
    setParams({}, { replace: true });
  }, [setParams]);
  const [panel, setPanel] = useState<Panel | null>(null);
  const closePanel = useCallback(() => setPanel(null), []);
  const isToday = date === todayInIst();

  /** An operator's block has no farmer or travel, so the job is read from its machine block. */
  function openJob(bookingId: number) {
    const block = schedule.data?.machineBlocks.find((item) => item.bookingId === bookingId);
    if (!block) return;
    const start = Date.parse(block.startsAt) + block.travelMinutes * 60_000;
    setPanel({
      kind: 'booking',
      booking: {
        id: bookingId,
        farmerName: block.farmerName ?? t('board.job'),
        detail: block.villageName ?? '',
        slot: {
          startsAt: new Date(start).toISOString(),
          hours: (Date.parse(block.endsAt) - start) / 3_600_000,
        },
        preferredDate: date,
        priority: 0,
      },
    });
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t('board.title')}
        icon={CalendarDays}
        action={
          <button
            type="button"
            className={ui.primary}
            onClick={() => setBooking(true)}
            aria-expanded={booking}
          >
            <Plus className="size-4" aria-hidden />
            {t('board.newBooking')}
          </button>
        }
      />
      <Drawer open={booking} title={t('board.form.title')} onClose={closeForm}>
        <BookingForm
          key={`${date}-${farmerId}`}
          date={date}
          from={farmerId ? { farmerId, ...(requestId ? { requestId } : {}) } : undefined}
          onDone={closeForm}
        />
      </Drawer>

      <Drawer
        open={panel !== null}
        title={
          panel?.kind === 'booking' ? panel.booking.farmerName : t(`board.${panel?.kind ?? 'leave'}.title`)
        }
        onClose={closePanel}
      >
        {panel?.kind === 'booking' && (
          <BookingActions key={panel.booking.id} booking={panel.booking} onDone={closePanel} />
        )}
        {panel?.kind === 'leave' && <LeaveForm date={date} onDone={closePanel} />}
        {panel?.kind === 'breakdown' && (
          <BreakdownForm machines={schedule.data?.machines ?? []} onDone={closePanel} />
        )}
      </Drawer>

      <section className="grid gap-4">
        <div className={`${ui.card} flex flex-wrap items-center gap-3 p-3`}>
          <div className="flex items-center rounded-xl border border-line bg-surface">
            <button
              type="button"
              className="grid size-11 place-items-center rounded-l-xl text-ink hover:bg-canvas"
              aria-label={t('board.previousDay')}
              onClick={() => setDate((current) => shiftDate(current, -1))}
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <label className="relative flex min-h-11 cursor-pointer items-center gap-2 border-x border-line px-4 font-semibold">
              <CalendarDays className="size-5 text-brand-600" aria-hidden />
              <span aria-hidden="true">{dayLabel(date, i18n.resolvedLanguage)}</span>
              <span className="sr-only">{t('board.date')}</span>
              <input
                type="date"
                value={date}
                onChange={(event) => event.target.value && setDate(event.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
            <button
              type="button"
              className="grid size-11 place-items-center rounded-r-xl text-ink hover:bg-canvas"
              aria-label={t('board.nextDay')}
              onClick={() => setDate((current) => shiftDate(current, 1))}
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </div>
          {!isToday && (
            <button type="button" className={ui.secondary} onClick={() => setDate(todayInIst())}>
              {t('board.today')}
            </button>
          )}
          <span
            role="status"
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${
              live
                ? 'bg-gold-50 text-gold-700 ring-1 ring-gold-100'
                : 'bg-status-neutral-bg text-status-neutral-text'
            }`}
          >
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${live ? 'animate-pulse-dot bg-gold' : 'bg-slate-400'}`}
            />
            {live ? t('board.live') : t('board.offline')}
          </span>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <button type="button" className={ui.secondary} onClick={() => setPanel({ kind: 'leave' })}>
              <CalendarOff className="size-4" aria-hidden />
              {t('board.leave.title')}
            </button>
            <button type="button" className={ui.secondary} onClick={() => setPanel({ kind: 'breakdown' })}>
              <TriangleAlert className="size-4" aria-hidden />
              {t('board.breakdown.title')}
            </button>
          </div>
        </div>
        {schedule.isPending ? (
          <div role="status" className={`${ui.card} grid gap-3 p-5`} aria-label={t('common.loading')}>
            {[0, 1, 2, 3, 4].map((row) => (
              <span key={row} className="h-11 animate-pulse rounded-xl bg-canvas" />
            ))}
          </div>
        ) : schedule.error ? (
          <div role="alert" className={`${ui.card} grid justify-items-start gap-3 p-5 text-sm`}>
            <p className="text-danger">{t('common.error')}</p>
            <button type="button" className={ui.secondary} onClick={() => void schedule.refetch()}>
              {t('common.retry')}
            </button>
          </div>
        ) : (
          <DayGrid schedule={schedule.data} onOpenJob={openJob} />
        )}
        <GridLegend />
      </section>

      <SlotOffers />

      <section className={`${ui.card} grid gap-4 p-5 sm:p-6`}>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-gold-50 text-gold-700">
            <Hourglass className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-lg font-bold">{t('board.queue.title')}</h2>
            <p className="text-sm text-muted">{t('board.queue.hint')}</p>
          </div>
        </div>
        <QueueTable
          onManage={(entry) =>
            setPanel({
              kind: 'booking',
              booking: {
                id: entry.bookingId,
                farmerName: entry.farmerName,
                detail: `${entry.serviceName} · ${entry.villageName}`,
                slot: null,
                preferredDate: entry.preferredDate,
                priority: entry.priority,
              },
            })
          }
        />
      </section>
    </div>
  );
}
