// The day grid: one row per machine and one per working operator, blocks placed by time between 6am and 8pm
// (Indian time). Travel at the start of a job is hatched, and on today's board a line marks the current time.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserRound } from 'lucide-react';
import { blockPosition, formatIstTime, hourMarks, todayInIst } from '@dharti/shared';
import { MachineIcon } from '../../../lib/machine-icons';
import { ui } from '../../../lib/ui';
import type { DaySchedule } from '../bookings.api';

const KIND_CLASSES: Record<string, string> = {
  job: 'bg-brand-50 text-brand-800 border-brand-600 ring-brand-100',
  breakdown: 'bg-status-danger-bg text-danger border-danger ring-red-100',
  maintenance: 'bg-slate-100 text-slate-700 border-slate-400 ring-slate-200',
  leave: 'bg-gold-50 text-gold-700 border-gold ring-gold-100',
};
const FALLBACK_CLASS = 'bg-status-neutral-bg text-status-neutral-text border-line ring-line';
const LABEL_COLUMN = '11rem';

type GridBlock = {
  id: number;
  kind: string;
  label: string;
  place: string | null;
  startsAt: string;
  endsAt: string;
  travelMinutes: number;
  bookingId: number | null;
};
type GridRow = {
  key: string;
  title: string;
  subtitle: string;
  type: string | null;
  group: 'machine' | 'operator';
  blocks: GridBlock[];
};
type Translate = (key: string, options?: Record<string, unknown>) => string;

function kindLabel(kind: string, t: Translate) {
  return kind === 'job' ? t('board.job') : t(`board.kind.${kind}`);
}

function buildRows(schedule: DaySchedule, t: Translate): GridRow[] {
  const machines: GridRow[] = schedule.machines.map((machine) => ({
    key: `machine-${machine.id}`,
    title: machine.code,
    subtitle: t(`machineTypes.${machine.type}`, { defaultValue: machine.type.replaceAll('_', ' ') }),
    type: machine.type,
    group: 'machine',
    blocks: schedule.machineBlocks
      .filter((block) => block.machineId === machine.id)
      .map((block) => ({
        id: block.id,
        kind: block.kind,
        label: block.kind === 'job' ? (block.farmerName ?? t('board.job')) : kindLabel(block.kind, t),
        place: block.villageName,
        startsAt: block.startsAt,
        endsAt: block.endsAt,
        travelMinutes: block.travelMinutes,
        bookingId: block.bookingId,
      })),
  }));

  // Operators appear on the days they have work or leave, so a quiet day is not a wall of empty rows.
  const byOperator = new Map<number, GridRow>();
  for (const block of schedule.operatorBlocks) {
    const row = byOperator.get(block.operatorId) ?? {
      key: `operator-${block.operatorId}`,
      title: block.operatorName,
      subtitle: t('board.operator'),
      type: null,
      group: 'operator' as const,
      blocks: [],
    };
    row.blocks.push({
      id: block.id,
      kind: block.kind,
      label: kindLabel(block.kind, t),
      place: null,
      startsAt: block.startsAt,
      endsAt: block.endsAt,
      travelMinutes: 0,
      bookingId: block.bookingId,
    });
    byOperator.set(block.operatorId, row);
  }
  const operators = [...byOperator.values()].sort((a, b) => a.title.localeCompare(b.title));
  return [...machines, ...operators];
}

/** Where "now" falls on today's grid, as a percentage, refreshed every minute; null on other days. */
function useNowPosition(date: string): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  if (date !== todayInIst(new Date(now))) return null;
  const position = blockPosition(new Date(now).toISOString(), new Date(now + 60_000).toISOString(), date);
  return position && position.left > 0 && position.left < 100 ? position.left : null;
}

type DayGridProps = { schedule: DaySchedule; onOpenJob: (bookingId: number) => void };

export function DayGrid({ schedule, onOpenJob }: DayGridProps) {
  const { t } = useTranslation();
  const now = useNowPosition(schedule.date);
  if (schedule.machines.length === 0)
    return <p className={`${ui.card} p-6 text-sm text-muted`}>{t('table.empty')}</p>;
  const rows = buildRows(schedule, t);
  const hourWidth = 100 / (hourMarks.length - 1);

  return (
    <div className={`${ui.card} overflow-x-auto`}>
      <div className="relative min-w-[60rem]" role="table" aria-label={t('board.gridLabel')}>
        {/* Hour lines and the current time, drawn once behind every row. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-4"
          style={{ left: LABEL_COLUMN }}
        >
          {hourMarks.map((hour, index) => (
            <span
              key={hour}
              className="absolute inset-y-0 w-px bg-line/70"
              style={{ left: `${index * hourWidth}%` }}
            />
          ))}
          {now !== null && (
            <span className="absolute inset-y-0 z-10 w-0.5 bg-brand-600" style={{ left: `${now}%` }}>
              <span className="absolute -left-[5px] top-9 size-3 rounded-full border-2 border-white bg-brand-600 shadow" />
            </span>
          )}
        </div>
        <div
          className="sticky top-0 grid border-b border-line bg-surface/95 pr-4 text-xs font-medium text-muted"
          style={{ gridTemplateColumns: `${LABEL_COLUMN} 1fr` }}
          role="row"
        >
          <div className="px-5 py-3 text-sm font-semibold text-ink" role="columnheader">
            {t('board.machineOrOperator')}
          </div>
          <div className="relative h-11" role="columnheader" aria-label={t('board.hours')}>
            {hourMarks.map((hour, index) => (
              <span
                key={hour}
                className="absolute top-3.5 -translate-x-1/2 whitespace-nowrap"
                style={{ left: `${index * hourWidth}%` }}
              >
                {t('board.hour', {
                  hour: hour % 12 === 0 ? 12 : hour % 12,
                  period: hour >= 12 ? 'pm' : 'am',
                })}
              </span>
            ))}
          </div>
        </div>
        {rows.map((row, index) => {
          const firstOperator = row.group === 'operator' && rows[index - 1]?.group !== 'operator';
          return (
            <div
              key={row.key}
              className={`grid pr-4 ${firstOperator ? 'border-t-2 border-brand-100' : 'border-t border-line/70 first-of-type:border-t-0'}`}
              style={{ gridTemplateColumns: `${LABEL_COLUMN} 1fr` }}
              role="row"
            >
              <div className="flex items-center gap-3 px-4 py-2.5" role="rowheader">
                <span
                  className={`${ui.iconTile} size-9 rounded-xl ${row.group === 'machine' ? 'bg-brand-50 text-brand-700' : 'bg-gold-50 text-gold-700'}`}
                >
                  {row.type ? (
                    <MachineIcon type={row.type} className="size-[18px]" />
                  ) : (
                    <UserRound className="size-[18px]" aria-hidden />
                  )}
                </span>
                <span className="grid min-w-0 leading-tight">
                  <span className="truncate text-sm font-semibold">{row.title}</span>
                  <span className="truncate text-xs capitalize text-muted">{row.subtitle}</span>
                </span>
              </div>
              <div className="relative h-14" role="cell">
                {row.blocks.map((block) => (
                  <Block key={block.id} block={block} date={schedule.date} onOpenJob={onOpenJob} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type BlockProps = { block: GridBlock; date: string; onOpenJob: DayGridProps['onOpenJob'] };

/** A job opens its actions; a repair or leave block only shows its time. */
function Block({ block, date, onOpenJob }: BlockProps) {
  const { t } = useTranslation();
  const position = blockPosition(block.startsAt, block.endsAt, date);
  if (!position) return null;
  const where = block.place ? ` · ${block.place}` : '';
  const drive = block.travelMinutes > 0 ? ` · ${t('board.travel', { minutes: block.travelMinutes })}` : '';
  const title = `${block.label} · ${formatIstTime(block.startsAt)} – ${formatIstTime(block.endsAt)}${where}${drive}`;
  const minutes = (Date.parse(block.endsAt) - Date.parse(block.startsAt)) / 60_000;
  const travelShare = minutes > 0 ? Math.min(60, (block.travelMinutes / minutes) * 100) : 0;
  const { bookingId } = block;
  const look = {
    title,
    'aria-label': title,
    className: `group absolute inset-y-2 flex overflow-hidden rounded-lg border-l-[3px] text-left ring-1 ring-inset transition hover:z-20 hover:shadow-lift ${KIND_CLASSES[block.kind] ?? FALLBACK_CLASS}`,
    style: { left: `${position.left}%`, width: `${position.width}%` },
  };
  const content = (
    <>
      {travelShare > 0 && (
        <span
          aria-hidden="true"
          className="hatch-travel h-full shrink-0"
          style={{ width: `${travelShare}%` }}
        />
      )}
      <span className="grid min-w-0 content-center px-2 text-xs leading-tight">
        <span className="truncate font-semibold">{block.label}</span>
        <span className="truncate opacity-80">{block.place ?? formatIstTime(block.startsAt)}</span>
      </span>
    </>
  );
  return bookingId === null ? (
    <div {...look}>{content}</div>
  ) : (
    <button type="button" {...look} onClick={() => onOpenJob(bookingId)}>
      {content}
    </button>
  );
}

/** What each colour on the grid means. */
export function GridLegend() {
  const { t } = useTranslation();
  const items = [
    { key: 'job', label: t('board.job'), swatch: 'bg-brand-50 border-l-[3px] border-brand-600' },
    { key: 'travel', label: t('board.legendTravel'), swatch: 'hatch-travel' },
    {
      key: 'breakdown',
      label: t('board.kind.breakdown'),
      swatch: 'bg-status-danger-bg border-l-[3px] border-danger',
    },
    {
      key: 'maintenance',
      label: t('board.kind.maintenance'),
      swatch: 'bg-slate-100 border-l-[3px] border-slate-400',
    },
    { key: 'leave', label: t('board.kind.leave'), swatch: 'bg-gold-50 border-l-[3px] border-gold' },
  ];
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
      {items.map((item) => (
        <li key={item.key} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-3.5 w-6 rounded ${item.swatch}`} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
