// Profit and use per machine for the period, the best earners first, with a switch to see only idle machines.
import { useTranslation } from 'react-i18next';
import type { DashboardMachine } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { MoneyText } from '../../../components/common/FormattedValue';
import { Pagination } from '../../../components/common/Pagination';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { ApiError } from '../../../lib/api-client';
import { useDashboardMachines, type DashboardPeriodFilter } from '../dashboard.api';

type MachineTableProps = {
  filter: DashboardPeriodFilter;
  idleOnly: boolean;
  page: number;
  onIdleOnlyChange: (idleOnly: boolean) => void;
  onPageChange: (page: number) => void;
};

export function MachineTable({ filter, idleOnly, page, onIdleOnlyChange, onPageChange }: MachineTableProps) {
  const { t } = useTranslation();
  const machines = useDashboardMachines({ ...filter, idleOnly, page });

  const money = (
    key: string,
    header: string,
    pick: (row: DashboardMachine) => string,
  ): DataColumn<DashboardMachine> => ({
    key,
    header,
    align: 'end',
    render: (row) => <MoneyText amount={pick(row)} />,
  });
  const columns: DataColumn<DashboardMachine>[] = [
    {
      key: 'machine',
      header: t('dashboard.machine'),
      render: (row) => (
        <span className="grid gap-1">
          <span className="font-medium">{row.code}</span>
          <span className="text-xs text-muted">{row.machineType}</span>
        </span>
      ),
    },
    money('income', t('dashboard.income'), (row) => row.income),
    money('diesel', t('dashboard.diesel'), (row) => row.dieselCost),
    money('repairs', t('dashboard.repairs'), (row) => row.repairCost),
    money('other', t('dashboard.otherCost'), (row) => row.otherCost),
    {
      key: 'profit',
      header: t('dashboard.profit'),
      align: 'end',
      render: (row) => (
        <span className={`font-semibold ${Number(row.profit) < 0 ? 'text-danger' : ''}`}>
          <MoneyText amount={row.profit} />
        </span>
      ),
    },
    {
      key: 'use',
      header: t('dashboard.use'),
      align: 'end',
      render: (row) =>
        row.jobs === 0 && Number(row.hoursWorked) === 0 ? (
          <StatusBadge
            label={row.status === 'under_repair' ? t('dashboard.inRepair') : t('dashboard.idle')}
            tone="warning"
          />
        ) : (
          <span className="tabular-nums">
            {t('dashboard.hoursInJobs', { hours: row.bookedHours, count: row.jobs })}
          </span>
        ),
    },
  ];

  const result = machines.data;
  return (
    <section aria-labelledby="machines-title" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="machines-title" className="text-lg font-semibold">
          {t('dashboard.machines')}
        </h2>
        <label className="inline-flex min-h-11 items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="size-5 accent-brand-600"
            checked={idleOnly}
            onChange={(event) => onIdleOnlyChange(event.target.checked)}
          />
          {t('dashboard.idleOnly')}
        </label>
      </div>
      <DataTable
        columns={columns}
        rows={result?.items ?? []}
        isLoading={machines.isPending}
        error={
          machines.error
            ? machines.error instanceof ApiError
              ? machines.error.message
              : t('table.error')
            : undefined
        }
        onRetry={() => void machines.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={idleOnly ? t('dashboard.noIdle') : t('table.empty')}
      />
      {result && (
        <Pagination
          page={result.page}
          pages={result.pages}
          onPageChange={onPageChange}
          previousLabel={t('common.previous')}
          nextLabel={t('common.next')}
          pageLabel={t('common.page', { current: result.page, total: result.pages })}
          navigationLabel={t('common.pagination')}
        />
      )}
    </section>
  );
}
