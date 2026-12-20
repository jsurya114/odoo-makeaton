// Spare part stock (PS-20): search, see what to reorder before the season, and record parts that arrived.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PackagePlus, Wrench } from 'lucide-react';
import type { SparePartItem } from '@dharti/shared';
import { CheckboxField } from '../../../components/common/CheckboxField';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { Drawer } from '../../../components/common/Drawer';
import { MoneyText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { SearchInput } from '../../../components/common/SearchInput';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { ApiError } from '../../../lib/api-client';
import { machineTypeKey } from '../../../lib/machine-icons';
import { ui } from '../../../lib/ui';
import { useDebouncedValue } from '../../../lib/use-debounced-value';
import { useListParams } from '../../../lib/use-list-params';
import { PurchaseForm } from '../components/PurchaseForm';
import { WorkshopTabs } from '../components/WorkshopTabs';
import { useSpareParts } from '../workshop.api';

const MIN_SEARCH = 2;

export function SparePartsPage() {
  const { t, i18n } = useTranslation();
  const { params, page, change, goToPage } = useListParams();
  const [text, setText] = useState(params.get('q') ?? '');
  const [arrived, setArrived] = useState<SparePartItem | null>(null);
  const typed = useDebouncedValue(text.trim());
  const wanted = typed.length >= MIN_SEARCH ? typed : '';
  const q = params.get('q') ?? '';
  const reorderOnly = params.get('reorder') === 'true';
  const parts = useSpareParts({ ...(q ? { q } : {}), reorderOnly, page });

  useEffect(() => {
    document.title = `${t('workshop.spareParts')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  // The address holds the search the list uses; typing replaces it instead of filling the browser history.
  useEffect(() => {
    if (q !== wanted) change('q', wanted, { replace: true });
  }, [q, wanted, change]);

  const columns: DataColumn<SparePartItem>[] = [
    {
      key: 'part',
      header: t('workshop.part'),
      render: (row) => (
        <span className="grid gap-1">
          <span className="font-medium">{row.name}</span>
          <span className="text-xs text-muted">{row.partNo}</span>
        </span>
      ),
    },
    {
      key: 'machineType',
      header: t('workshop.machineType'),
      render: (row) =>
        t(`machineTypes.${machineTypeKey(row.machineType)}`, { defaultValue: row.machineType }),
    },
    {
      key: 'stock',
      header: t('workshop.stock'),
      render: (row) => (
        <StatusBadge
          label={row.needsReorder ? t('workshop.reorder') : t('workshop.inStock')}
          tone={row.needsReorder ? 'warning' : 'success'}
        />
      ),
    },
    {
      key: 'onHand',
      header: t('workshop.onHand'),
      align: 'end',
      render: (row) => (
        <span className="grid justify-items-end gap-0.5">
          <span className="font-semibold">{row.onHand}</span>
          <span className="text-xs text-muted">{t('workshop.reorderAt', { count: row.reorderLevel })}</span>
        </span>
      ),
    },
    {
      key: 'cost',
      header: t('workshop.unitCost'),
      align: 'end',
      render: (row) => <MoneyText amount={row.unitCost} />,
    },
    {
      key: 'action',
      header: '',
      render: (row) => (
        <button
          type="button"
          className={ui.rowAction}
          aria-label={t('workshop.recordArrivalOf', { name: row.name })}
          onClick={() => setArrived(row)}
        >
          <PackagePlus className="size-4" aria-hidden />
          {t('workshop.recordArrival')}
        </button>
      ),
    },
  ];

  const result = parts.data;
  return (
    <section>
      <PageHeader title={t('workshop.title')} icon={Wrench} description={t('workshop.sparePartsHelp')} />
      <WorkshopTabs />
      <div className={`${ui.card} mb-4 grid items-end gap-4 p-4 sm:grid-cols-[1fr_auto]`}>
        <SearchInput
          label={t('workshop.search')}
          placeholder={t('workshop.searchHint')}
          value={text}
          onChange={setText}
        />
        <CheckboxField
          label={t('workshop.reorderOnly')}
          checked={reorderOnly}
          onChange={(checked) => change('reorder', checked ? 'true' : null)}
        />
      </div>
      <DataTable
        dense
        columns={columns}
        rows={result?.items ?? []}
        isLoading={parts.isPending}
        error={
          parts.error ? (parts.error instanceof ApiError ? parts.error.message : t('table.error')) : undefined
        }
        onRetry={() => void parts.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={q || reorderOnly ? t('workshop.noParts') : t('table.empty')}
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
      <Drawer
        open={arrived !== null}
        title={t('workshop.recordArrivalTitle')}
        onClose={() => setArrived(null)}
      >
        {arrived && <PurchaseForm part={arrived} onSaved={() => setArrived(null)} />}
      </Drawer>
    </section>
  );
}
