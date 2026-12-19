// The period at a glance: money in and out, how busy the fleet was, and what farmers owe today.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DashboardSummary } from '@dharti/shared';
import { MoneyText } from '../../../components/common/FormattedValue';
import { ui } from '../../../lib/ui';

type Tile = { key: string; label: string; value: ReactNode; tone?: string };

export function SummaryCards({ summary }: { summary: DashboardSummary }) {
  const { t } = useTranslation();
  const loss = Number(summary.profit) < 0;
  const tiles: Tile[] = [
    { key: 'income', label: t('dashboard.income'), value: <MoneyText amount={summary.income} /> },
    { key: 'cost', label: t('dashboard.runningCost'), value: <MoneyText amount={summary.runningCost} /> },
    {
      key: 'profit',
      label: t('dashboard.profit'),
      value: <MoneyText amount={summary.profit} />,
      tone: loss ? 'text-danger' : 'text-brand-700',
    },
    {
      key: 'use',
      label: t('dashboard.bookedHours'),
      value: t('dashboard.hoursInJobs', { hours: summary.bookedHours, count: summary.jobs }),
    },
    {
      key: 'idle',
      label: t('dashboard.idleMachines'),
      value: t('dashboard.idleOf', { idle: summary.idleMachines, total: summary.machines }),
      tone: summary.idleMachines > 0 ? 'text-warning' : undefined,
    },
    {
      key: 'dues',
      label: t('dashboard.amountOwed'),
      value: <MoneyText amount={summary.amountOwed} />,
      tone: Number(summary.amountOwed) > 0 ? 'text-warning' : undefined,
    },
  ];
  return (
    <div className="grid gap-2">
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {tiles.map((tile) => (
          <div key={tile.key} className={`${ui.card} p-4 sm:p-6`}>
            <dt className="text-sm text-muted">{tile.label}</dt>
            <dd className={`mt-1 text-xl font-semibold tabular-nums sm:text-2xl ${tile.tone ?? ''}`}>
              {tile.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted">
        {t('dashboard.duesNote', { farmers: summary.farmersOwing, villages: summary.villagesOwing })}
      </p>
    </div>
  );
}
