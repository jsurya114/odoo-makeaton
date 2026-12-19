// The day grid: one row per machine, blocks placed by time between 6am and 8pm (Indian time).
import { useTranslation } from 'react-i18next';
import { blockPosition, formatIstTime, hourMarks } from '@dharti/shared';
import type { DaySchedule, MachineBlock } from '../bookings.api';

const KIND_CLASSES: Record<string, string> = {
  job: 'bg-brand-100 text-brand-700 border-brand-700',
  breakdown: 'bg-status-danger-bg text-danger border-danger',
  maintenance: 'bg-status-warning-bg text-warning border-warning',
};
const FALLBACK_CLASS = 'bg-status-neutral-bg text-status-neutral-text border-line';

function blockLabel(block: MachineBlock, t: (key: string) => string) {
  if (block.kind === 'job') return block.farmerName ?? t('board.job');
  return t(`board.kind.${block.kind}`);
}

export function DayGrid({ schedule }: { schedule: DaySchedule }) {
  const { t } = useTranslation();
  if (schedule.machines.length === 0) return <p className="p-6 text-sm text-muted">{t('table.empty')}</p>;

  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface">
      <div className="min-w-[48rem]" role="table" aria-label={t('board.gridLabel')}>
        <div className="grid grid-cols-[7rem_1fr] border-b border-line text-xs text-muted" role="row">
          <div className="px-3 py-2 font-semibold" role="columnheader">
            {t('board.machine')}
          </div>
          <div className="relative h-8" role="columnheader" aria-label={t('board.hours')}>
            {hourMarks.map((hour, index) => (
              <span
                key={hour}
                className="absolute top-2 -translate-x-1/2"
                style={{ left: `${(index / (hourMarks.length - 1)) * 100}%` }}
              >
                {hour % 12 === 0 ? 12 : hour % 12}
                {hour >= 12 ? 'pm' : 'am'}
              </span>
            ))}
          </div>
        </div>
        {schedule.machines.map((machine) => {
          const blocks = schedule.machineBlocks.filter((block) => block.machineId === machine.id);
          return (
            <div
              key={machine.id}
              className="grid grid-cols-[7rem_1fr] border-b border-line last:border-b-0"
              role="row"
            >
              <div className="px-3 py-3 text-sm" role="rowheader">
                <p className="font-semibold">{machine.code}</p>
                <p className="text-xs text-muted">{machine.type.replaceAll('_', ' ')}</p>
              </div>
              <div className="relative h-14" role="cell">
                {blocks.map((block) => {
                  const position = blockPosition(block.startsAt, block.endsAt);
                  if (!position) return null;
                  const where = block.villageName ? ` · ${block.villageName}` : '';
                  const drive =
                    block.travelMinutes > 0
                      ? ` · ${t('board.travel', { minutes: block.travelMinutes })}`
                      : '';
                  const title = `${blockLabel(block, t)} · ${formatIstTime(block.startsAt)} – ${formatIstTime(block.endsAt)}${where}${drive}`;
                  return (
                    <div
                      key={block.id}
                      title={title}
                      aria-label={title}
                      className={`absolute top-2 h-10 overflow-hidden rounded-md border-l-4 px-2 py-1 text-xs leading-tight ${KIND_CLASSES[block.kind] ?? FALLBACK_CLASS}`}
                      style={{ left: `${position.left}%`, width: `${position.width}%` }}
                    >
                      <p className="truncate font-semibold">{blockLabel(block, t)}</p>
                      <p className="truncate">{block.villageName ?? formatIstTime(block.startsAt)}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
