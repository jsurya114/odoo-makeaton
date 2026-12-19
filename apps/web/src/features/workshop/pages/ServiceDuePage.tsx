// Engines by how soon they need a service (PS-19), the most urgent first, with a switch to see only those due.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Wrench } from 'lucide-react';
import type { ServiceDueItem } from '@dharti/shared';
import { CheckboxField } from '../../../components/common/CheckboxField';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { ApiError } from '../../../lib/api-client';
import { MachineIcon, machineTypeKey } from '../../../lib/machine-icons';
import { useListParams } from '../../../lib/use-list-params';
import { WorkshopTabs } from '../components/WorkshopTabs';
import { useServiceDue } from '../workshop.api';

type ServiceDueRow = ServiceDueItem & { id: number };

export function ServiceDuePage() {
  const { t, i18n } = useTranslation();
  const { params, page, change, goToPage } = useListParams();
  const dueOnly = params.get('due') === 'true';
  const engines = useServiceDue({ dueOnly, page });

  useEffect(() => {
    document.title = `${t('workshop.serviceDue')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  const hours = (
    key: string,
    header: string,
    pick: (row: ServiceDueRow) => string | null,
  ): DataColumn<ServiceDueRow> => ({
    key,
    header,
    align: 'end',
    render: (row) => {
      const value = pick(row);
      // Number() only drops the trailing zeros of "900.0"; nothing is calculated here.
      return value === null ? '–' : t('workshop.hours', { hours: Number(value) });
    },
  });
  const columns: DataColumn<ServiceDueRow>[] = [
    {
      key: 'machine',
      header: t('workshop.machine'),
      render: (row) => (
        <span className="flex items-center gap-3">
          <MachineIcon type={machineTypeKey(row.machineType)} className="size-5 text-brand-600" />
          <span className="grid gap-1">
            <span className="font-medium">{row.code}</span>
            <span className="text-xs text-muted">
              {t(`machineTypes.${machineTypeKey(row.machineType)}`, { defaultValue: row.machineType })}
            </span>
          </span>
        </span>
      ),
    },
    {
      key: 'status',
      header: t('workshop.service'),
      render: (row) => (
        <StatusBadge
          label={row.isDue ? t('workshop.due') : t('workshop.notDue')}
          tone={row.isDue ? 'danger' : 'success'}
        />
      ),
    },
    hours('engineHours', t('workshop.engineHours'), (row) => row.engineHours),
    {
      key: 'sinceService',
      header: t('workshop.sinceService'),
      align: 'end',
      render: (row) =>
        t('workshop.hoursOfInterval', {
          hours: Number(row.hoursSinceService),
          interval: row.serviceIntervalHours,
        }),
    },
    hours('overdue', t('workshop.hoursOverdue'), (row) => (row.isDue ? row.hoursOverdue : null)),
    hours('left', t('workshop.hoursLeft'), (row) => row.hoursLeft),
  ];

  const result = engines.data;
  return (
    <section>
      <PageHeader title={t('workshop.title')} icon={Wrench} description={t('workshop.serviceDueHelp')} />
      <WorkshopTabs />
      <div className="mb-4">
        <CheckboxField
          label={t('workshop.dueOnly')}
          checked={dueOnly}
          onChange={(checked) => change('due', checked ? 'true' : null)}
        />
      </div>
      <DataTable
        columns={columns}
        rows={result?.items.map((item) => ({ ...item, id: item.machineId })) ?? []}
        isLoading={engines.isPending}
        error={
          engines.error
            ? engines.error instanceof ApiError
              ? engines.error.message
              : t('table.error')
            : undefined
        }
        onRetry={() => void engines.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={dueOnly ? t('workshop.noneDue') : t('table.empty')}
      />
      {result && (
        <Pagination
          page={result.page}
          pages={result.pages}
          onPageChange={goToPage}
          previousLabel={t('common.previous')}
          nextLabel={t('common.next')}
          pageLabel={t('common.page', { current: result.page, total: result.pages })}
          navigationLabel={t('common.pagination')}
        />
      )}
    </section>
  );
}
