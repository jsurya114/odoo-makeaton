// Owner and staff home: a greeting, today's numbers, machine use, what needs attention and the biggest dues.
// Every number comes from the live API (schedule, queue, khata, requests, outbox); nothing here is made up.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CircleCheck,
  ClipboardList,
  Hourglass,
  IndianRupee,
  Mail,
  Plus,
  Tractor,
  TriangleAlert,
  UserRoundPlus,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { blockPosition, formatIstTime, todayInIst } from '@dharti/shared';
import banner from '../../../assets/banner-tractor.webp';
import { MoneyText } from '../../../components/common/FormattedValue';
import { MachineIcon } from '../../../lib/machine-icons';
import { initials, partOfDay, ui } from '../../../lib/ui';
import { useCurrentUser } from '../../auth/auth.api';
import { useQueue, useSchedule, type DaySchedule } from '../../bookings/bookings.api';
import { useOutbox } from '../../outbox/outbox.api';
import { useRequests } from '../../requests/requests.api';
import { useTopDues } from '../home.api';

export function OverviewPage() {
  const { t } = useTranslation();
  const { data: session } = useCurrentUser();
  const name = session?.user.fullName?.split(' ')[0];
  return (
    <div className="grid gap-6">
      <h1 className="sr-only">{t('navigation.home')}</h1>
      <Welcome name={name} />
      <Numbers />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <MachineUse />
        <Attention />
      </div>
      <Dues />
    </div>
  );
}

function Welcome({ name }: { name: string | undefined }) {
  const { t } = useTranslation();
  const greeting = t(`home.greeting.${partOfDay()}`);
  return (
    <section className="relative isolate animate-rise overflow-hidden rounded-[1.5rem] border border-brand-100 bg-gradient-to-r from-brand-50 via-brand-50 to-brand-50/60 shadow-card">
      {/* Phones and tablets: the photo is a strip above the greeting. Wide screens: it fills the right side
          and fades into the card, with the tractor clear of the text. */}
      <img
        src={banner}
        alt=""
        className="h-36 w-full border-b border-brand-100 object-cover object-[60%_center] sm:h-44 lg:absolute lg:inset-y-0 lg:right-0 lg:-z-10 lg:h-full lg:w-[54%] lg:border-0 lg:object-[70%_center] lg:[mask-image:linear-gradient(to_right,transparent,black_35%)] xl:w-[62%]"
      />
      <div className="p-6 sm:p-8 lg:max-w-[26rem] lg:py-9 xl:max-w-md">
        <p className="text-sm font-semibold text-brand-700">{t('app.name')}</p>
        <p className="mt-1 text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          {name ? `${greeting}, ${name}` : greeting}
        </p>
        <p className="mt-2 max-w-sm text-sm text-ink/70 lg:max-w-xs xl:max-w-sm">{t('home.subtitle')}</p>
        <div className="mt-5 grid gap-3 sm:flex sm:flex-wrap">
          <Link to="/bookings" className={ui.primary}>
            <Plus className="size-4" aria-hidden />
            {t('board.newBooking')}
          </Link>
          <Link to="/farmers/new" className={`${ui.secondary} bg-white/80 backdrop-blur`}>
            <UserRoundPlus className="size-4" aria-hidden />
            {t('farmers.new')}
          </Link>
        </div>
      </div>
    </section>
  );
}

function jobMachines(schedule: DaySchedule | undefined) {
  if (!schedule) return { out: undefined, jobs: undefined };
  const jobs = schedule.machineBlocks.filter((block) => block.kind === 'job');
  return {
    out: new Set(jobs.map((block) => block.machineId)).size,
    jobs: new Set(jobs.map((block) => block.bookingId ?? block.id)).size,
  };
}

function Numbers() {
  const { t } = useTranslation();
  const schedule = useSchedule(todayInIst());
  const queue = useQueue(1);
  const dues = useTopDues();
  const { out, jobs } = jobMachines(schedule.data);
  const machines = schedule.data?.machines.length;
  return (
    <section aria-label={t('home.today')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <Stat
        icon={Tractor}
        label={t('home.stats.machinesOut')}
        value={out}
        note={machines !== undefined ? t('home.stats.ofMachines', { count: machines }) : undefined}
        to="/bookings"
      />
      <Stat icon={CalendarDays} label={t('home.stats.jobsToday')} value={jobs} to="/bookings" />
      <Stat
        icon={Hourglass}
        label={t('home.stats.waiting')}
        value={queue.data?.total}
        tone="gold"
        to="/bookings"
      />
      <Stat icon={IndianRupee} label={t('home.stats.owing')} value={dues.data?.total} to="/farmers" />
    </section>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  note,
  tone = 'green',
  to,
}: {
  icon: LucideIcon;
  label: string;
  value: number | undefined;
  note?: string;
  tone?: 'green' | 'gold';
  to: string;
}) {
  return (
    <Link
      to={to}
      className={`${ui.card} group grid animate-rise content-start gap-3 p-4 no-underline sm:gap-4 sm:p-5 transition hover:-translate-y-0.5 hover:shadow-lift`}
    >
      {/* The number comes straight after the icon row, so all four numbers line up however long a label is. */}
      <span className="flex items-center justify-between">
        <span
          className={`${ui.iconTile} size-11 ${tone === 'gold' ? 'bg-gold-50 text-gold-700' : 'bg-brand-50 text-brand-600'}`}
        >
          <Icon className="size-5" aria-hidden />
        </span>
        <ArrowRight
          className="size-4 text-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100"
          aria-hidden
        />
      </span>
      <span className="grid min-w-0 gap-0.5">
        {value === undefined ? (
          <span className="h-9 w-14 animate-pulse rounded-lg bg-canvas" />
        ) : (
          <span className="text-3xl font-bold leading-9 tabular-nums text-ink">{value}</span>
        )}
        <span className="text-sm font-medium text-ink/75">{label}</span>
        {note && <span className="text-xs text-muted">{note}</span>}
      </span>
    </Link>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${ui.card} animate-rise p-5 sm:p-6`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function MachineUse() {
  const { t } = useTranslation();
  const date = todayInIst();
  const schedule = useSchedule(date);
  const rows = (schedule.data?.machines ?? [])
    .map((machine) => {
      const blocks = schedule.data!.machineBlocks.filter((block) => block.machineId === machine.id);
      const busy = blocks
        .filter((block) => block.kind === 'job')
        .reduce((sum, block) => sum + (blockPosition(block.startsAt, block.endsAt, date)?.width ?? 0), 0);
      return {
        machine,
        use: Math.min(100, Math.round(busy)),
        down: blocks.some((b) => b.kind === 'breakdown'),
      };
    })
    .sort((a, b) => b.use - a.use)
    .slice(0, 7);
  return (
    <Panel
      title={t('home.machineUse')}
      action={
        <Link to="/bookings" className="text-sm font-semibold text-brand-700 hover:underline">
          {t('home.openBoard')}
        </Link>
      }
    >
      {schedule.isPending ? (
        <Skeleton rows={5} />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted">{t('table.empty')}</p>
      ) : (
        <ul className="grid gap-4">
          {rows.map(({ machine, use, down }) => {
            return (
              <li
                key={machine.id}
                className="grid grid-cols-[2.5rem_5.5rem_1fr_2.75rem] items-center gap-3 sm:grid-cols-[2.5rem_9rem_1fr_3rem]"
              >
                <span className={`${ui.iconTile} size-10 rounded-xl bg-canvas text-brand-700`}>
                  <MachineIcon type={machine.type} className="size-5" />
                </span>
                <span className="grid min-w-0 leading-tight">
                  <span className="truncate text-sm font-semibold">{machine.code}</span>
                  <span className="truncate text-xs text-muted">
                    {t(`machineTypes.${machine.type}`, { defaultValue: machine.type.replaceAll('_', ' ') })}
                  </span>
                </span>
                <span
                  className="h-2.5 overflow-hidden rounded-full bg-brand-50"
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={use}
                  aria-label={machine.code}
                >
                  <span
                    className={`block h-full rounded-full transition-[width] duration-700 ${down ? 'bg-danger' : use >= 70 ? 'bg-gold' : 'bg-brand-600'}`}
                    style={{ width: `${Math.max(use, 2)}%` }}
                  />
                </span>
                <span className="text-right text-sm font-semibold tabular-nums">{use}%</span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function Attention() {
  const { t } = useTranslation();
  const date = todayInIst();
  const schedule = useSchedule(date);
  const requests = useRequests({ status: 'new', page: 1 });
  const outbox = useOutbox('queued');
  const codes = new Map((schedule.data?.machines ?? []).map((machine) => [machine.id, machine.code]));
  const problems = (schedule.data?.machineBlocks ?? []).filter(
    (block) => block.kind === 'breakdown' || block.kind === 'maintenance',
  );
  const queued = outbox.data?.pages[0]?.items.length ?? 0;
  const moreQueued = Boolean(outbox.data?.pages[0]?.nextCursor);
  const newRequests = requests.data?.total ?? 0;
  const isEmpty = problems.length === 0 && queued === 0 && newRequests === 0;

  return (
    <Panel title={t('home.attention')}>
      {schedule.isPending ? (
        <Skeleton rows={3} />
      ) : isEmpty ? (
        <p className="flex items-center gap-3 rounded-2xl bg-brand-50 p-4 text-sm font-medium text-brand-700">
          <CircleCheck className="size-5" aria-hidden />
          {t('home.allClear')}
        </p>
      ) : (
        <ul className="grid gap-3">
          {problems.map((block) => (
            <AttentionRow
              key={block.id}
              tone={block.kind === 'breakdown' ? 'danger' : 'warning'}
              icon={block.kind === 'breakdown' ? TriangleAlert : Wrench}
              title={`${t(`board.kind.${block.kind}`)} · ${codes.get(block.machineId) ?? ''}`}
              detail={`${formatIstTime(block.startsAt)} – ${formatIstTime(block.endsAt)}`}
              to="/bookings"
            />
          ))}
          {newRequests > 0 && (
            <AttentionRow
              tone="warning"
              icon={ClipboardList}
              title={t('home.newRequests', { count: newRequests })}
              detail={t('home.newRequestsHint')}
              to="/requests"
            />
          )}
          {queued > 0 && (
            <AttentionRow
              tone="neutral"
              icon={Mail}
              title={t('home.queuedMessages', { count: queued, more: moreQueued ? '+' : '' })}
              detail={t('home.queuedMessagesHint')}
              to="/outbox"
            />
          )}
        </ul>
      )}
    </Panel>
  );
}

const ATTENTION_TONES = {
  danger: 'border-red-100 bg-status-danger-bg text-danger',
  warning: 'border-gold-100 bg-gold-50 text-gold-700',
  neutral: 'border-line bg-canvas text-ink',
} as const;

function AttentionRow({
  tone,
  icon: Icon,
  title,
  detail,
  to,
}: {
  tone: keyof typeof ATTENTION_TONES;
  icon: LucideIcon;
  title: string;
  detail: string;
  to: string;
}) {
  return (
    <li>
      <Link
        to={to}
        className={`flex items-center gap-3 rounded-2xl border p-3.5 no-underline transition hover:shadow-card ${ATTENTION_TONES[tone]}`}
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/70">
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="grid min-w-0 flex-1 leading-tight">
          <span className="truncate text-sm font-semibold">{title}</span>
          <span className="truncate text-xs opacity-80">{detail}</span>
        </span>
        <ArrowRight className="size-4 shrink-0" aria-hidden />
      </Link>
    </li>
  );
}

function Dues() {
  const { t } = useTranslation();
  const dues = useTopDues();
  return (
    <Panel
      title={t('home.dues')}
      action={
        <Link to="/farmers" className="text-sm font-semibold text-brand-700 hover:underline">
          {t('home.allFarmers')}
        </Link>
      }
    >
      {dues.isPending ? (
        <Skeleton rows={3} />
      ) : dues.isError ? (
        <p className="text-sm text-danger">{t('common.error')}</p>
      ) : (dues.data?.items.length ?? 0) === 0 ? (
        <p className="flex items-center gap-3 rounded-2xl bg-brand-50 p-4 text-sm font-medium text-brand-700">
          <CircleCheck className="size-5" aria-hidden />
          {t('home.noDues')}
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {dues.data!.items.map((row) => (
            <li key={row.farmerId}>
              <Link
                to={`/farmers/${row.farmerId}`}
                className="flex items-center gap-3 rounded-2xl border border-line p-3 no-underline transition hover:border-brand-200 hover:bg-brand-50/50 xl:grid xl:justify-items-start"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700">
                  {initials(row.fullName)}
                </span>
                <span className="grid min-w-0 flex-1 leading-tight">
                  <span className="truncate text-sm font-semibold text-ink">{row.fullName}</span>
                  <span className="text-xs tabular-nums text-muted">{row.phone}</span>
                </span>
                <span className="rounded-full bg-gold-50 px-2.5 py-1 text-sm font-semibold tabular-nums text-gold-700">
                  <MoneyText amount={row.balanceDue} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Skeleton({ rows }: { rows: number }) {
  return (
    <div role="status" className="grid gap-3" aria-busy="true">
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} className="h-10 animate-pulse rounded-xl bg-canvas" />
      ))}
    </div>
  );
}
