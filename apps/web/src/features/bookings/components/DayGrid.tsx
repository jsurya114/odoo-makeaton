// The day grid: one row per machine and one per working operator, blocks placed by time between 6am and 8pm
// (Indian time).
import { useTranslation } from 'react-i18next';
import { blockPosition, formatIstTime, hourMarks } from '@dharti/shared';
import type { DaySchedule } from '../bookings.api';

const KIND_CLASSES: Record<string, string> = {
  job: 'bg-brand-100 text-brand-700 border-brand-700',
  breakdown: 'bg-status-danger-bg text-danger border-danger',
  maintenance: 'bg-status-warning-bg text-warning border-warning',
  leave: 'bg-status-warning-bg text-warning border-warning',
};
const FALLBACK_CLASS = 'bg-status-neutral-bg text-status-neutral-text border-line';

type GridBlock = {
  id: number;
  kind: string;
  label: string;
  place: string | null;
  startsAt: string;
  endsAt: string;
  travelMinutes: number;
};
type GridRow = { key: string; title: string; subtitle: string; blocks: GridBlock[] };
type Translate = (key: string, options?: Record<string, unknown>) => string;

function kindLabel(kind: string, t: Translate) {
  return kind === 'job' ? t('board.job') : t(`board.kind.${kind}`);
}

function buildRows(schedule: DaySchedule, t: Translate): GridRow[] {
  const machines: GridRow[] = schedule.machines.map((machine) => ({
    key: `machine-${machine.id}`,
    title: machine.code,
    subtitle: machine.type.replaceAll('_', ' '),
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
      })),
  }));

  // Operators appear on the days they have work or leave, so a quiet day is not a wall of empty rows.
  const byOperator = new Map<number, GridRow>();
  for (const block of schedule.operatorBlocks) {
    const row = byOperator.get(block.operatorId) ?? {
      key: `operator-${block.operatorId}`,
      title: block.operatorName,
      subtitle: t('board.operator'),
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
    });
    byOperator.set(block.operatorId, row);
  }
  const operators = [...byOperator.values()].sort((a, b) => a.title.localeCompare(b.title));
  return [...machines, ...operators];
}

export function DayGrid({ schedule }: { schedule: DaySchedule }) {
  const { t } = useTranslation();
  if (schedule.machines.length === 0) return <p className="p-6 text-sm text-muted">{t('table.empty')}</p>;
  const rows = buildRows(schedule, t);

  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface">
      <div className="min-w-[48rem]" role="table" aria-label={t('board.gridLabel')}>
        <div className="grid grid-cols-[8rem_1fr] border-b border-line text-xs text-muted" role="row">
          <div className="px-3 py-2 font-semibold" role="columnheader">
            {t('board.machineOrOperator')}
          </div>
          <div className="relative h-8" role="columnheader" aria-label={t('board.hours')}>
            {hourMarks.map((hour, index) => (
              <span
                key={hour}
                className="absolute top-2 -translate-x-1/2"
                style={{ left: `${(index / (hourMarks.length - 1)) * 100}%` }}
              >
                {t('board.hour', {
                  hour: hour % 12 === 0 ? 12 : hour % 12,
                  period: hour >= 12 ? 'pm' : 'am',
                })}
              </span>
            ))}
          </div>
        </div>
        {rows.map((row) => (
          <div
            key={row.key}
            className="grid grid-cols-[8rem_1fr] border-b border-line last:border-b-0"
            role="row"
          >
            <div className="px-3 py-3 text-sm" role="rowheader">
              <p className="truncate font-semibold">{row.title}</p>
              <p className="text-xs text-muted">{row.subtitle}</p>
            </div>
            <div className="relative h-14" role="cell">
              {row.blocks.map((block) => {
                const position = blockPosition(block.startsAt, block.endsAt, schedule.date);
                if (!position) return null;
                const where = block.place ? ` · ${block.place}` : '';
                const drive =
                  block.travelMinutes > 0 ? ` · ${t('board.travel', { minutes: block.travelMinutes })}` : '';
                const title = `${block.label} · ${formatIstTime(block.startsAt)} – ${formatIstTime(block.endsAt)}${where}${drive}`;
                return (
                  <div
                    key={block.id}
                    title={title}
                    aria-label={title}
                    className={`absolute top-2 h-10 overflow-hidden rounded-md border-l-4 px-2 py-1 text-xs leading-tight ${KIND_CLASSES[block.kind] ?? FALLBACK_CLASS}`}
                    style={{ left: `${position.left}%`, width: `${position.width}%` }}
                  >
                    <p className="truncate font-semibold">{block.label}</p>
                    <p className="truncate">{block.place ?? formatIstTime(block.startsAt)}</p>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
