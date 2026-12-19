// A partner's equipment: what they listed, whether the office approved it, and a form to list more.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Tractor } from 'lucide-react';
import type { EquipmentItem } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { Drawer } from '../../../components/common/Drawer';
import { DateText, InstantDateText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { useListParams } from '../../../lib/use-list-params';
import { EquipmentForm } from '../components/EquipmentForm';
import { EquipmentMeter, EquipmentName, EquipmentStatusCell } from '../components/EquipmentCells';
import { useMyEquipment, usePartnerMachineTypes } from '../partners.api';

export function MyEquipmentPage() {
  const { t, i18n } = useTranslation();
  const { page, goToPage } = useListParams();
  const [isAdding, setAdding] = useState(false);
  const types = usePartnerMachineTypes();
  const equipment = useMyEquipment(page);

  useEffect(() => {
    document.title = `${t('partners.myEquipment')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  const columns: DataColumn<EquipmentItem>[] = [
    { key: 'name', header: t('partners.equipment'), render: (row) => <EquipmentName item={row} /> },
    {
      key: 'condition',
      header: t('partners.condition'),
      render: (row) => t(`partners.conditions.${row.condition}`),
    },
    { key: 'meter', header: t('workshop.engineHours'), render: (row) => <EquipmentMeter item={row} /> },
    {
      key: 'service',
      header: t('partners.lastServiceOn'),
      render: (row) => (row.lastServiceOn ? <DateText date={row.lastServiceOn} /> : '–'),
    },
    { key: 'status', header: t('partners.status'), render: (row) => <EquipmentStatusCell item={row} /> },
    {
      key: 'listed',
      header: t('partners.listedOn'),
      render: (row) => <InstantDateText at={row.createdAt} />,
    },
  ];

  const result = equipment.data;
  return (
    <section>
      <PageHeader
        title={t('partners.myEquipment')}
        icon={Tractor}
        description={t('partners.myEquipmentHelp')}
        action={
          <button type="button" className={ui.primary} onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden />
            {t('partners.addEquipment')}
          </button>
        }
      />
      <DataTable
        columns={columns}
        rows={result?.items ?? []}
        isLoading={equipment.isPending}
        error={
          equipment.error
            ? equipment.error instanceof ApiError
              ? equipment.error.message
              : t('table.error')
            : undefined
        }
        onRetry={() => void equipment.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={t('partners.noEquipment')}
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
      <Drawer open={isAdding} title={t('partners.addEquipment')} onClose={() => setAdding(false)}>
        {isAdding && <EquipmentForm types={types.data ?? []} onSaved={() => setAdding(false)} />}
      </Drawer>
    </section>
  );
}
