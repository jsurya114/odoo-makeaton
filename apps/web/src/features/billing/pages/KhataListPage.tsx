// The khata book (owner and staff): every farmer with what was billed, paid and is due, the most owed first.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { IndianRupee } from 'lucide-react';
import type { KhataItem, VillageItem } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { MoneyText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { SearchInput } from '../../../components/common/SearchInput';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { localizedName } from '../../../lib/localized';
import { ui } from '../../../lib/ui';
import { useDebouncedValue } from '../../../lib/use-debounced-value';
import { useListParams } from '../../../lib/use-list-params';
import { VillagePicker } from '../../farmers/components/VillagePicker';
import { useKhataList } from '../billing.api';

const MIN_SEARCH = 2;

type KhataRow = KhataItem & { id: number };

export function KhataListPage() {
  const { t, i18n } = useTranslation();
  const { params, page, change, goToPage } = useListParams();
  const [, setParams] = useSearchParams();
  const [text, setText] = useState(params.get('q') ?? '');
  const typed = useDebouncedValue(text.trim());
  const wanted = typed.length >= MIN_SEARCH ? typed : '';
  const q = params.get('q') ?? '';
  const owing = (['true', 'false'] as const).find((value) => value === params.get('owing'));
  // The village's name is kept in the address only to show it in the picker after a refresh.
  const villageId = Number(params.get('villageId')) || undefined;
  const village = villageId ? { id: villageId, name: params.get('village') ?? '', nameHi: null } : null;
  const khata = useKhataList({
    ...(q ? { q } : {}),
    ...(villageId ? { villageId } : {}),
    ...(owing ? { owing } : {}),
    page,
  });
  const result = khata.data;

  useEffect(() => {
    document.title = `${t('khata.title')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  // The address holds the search the list uses; typing replaces it instead of filling the browser history.
  useEffect(() => {
    if (q !== wanted) change('q', wanted, { replace: true });
  }, [q, wanted, change]);

  // The id and the name change together, in one step: two address changes in a row would lose the first.
  function filterByVillage(next: VillageItem | null) {
    setParams((previous) => {
      const search = new URLSearchParams(previous);
      search.delete('page');
      search.delete('villageId');
      search.delete('village');
      if (next) {
        search.set('villageId', String(next.id));
        search.set('village', next.name);
      }
      return search;
    });
  }

  const money = (
    key: string,
    header: string,
    pick: (row: KhataRow) => string,
    className?: string,
  ): DataColumn<KhataRow> => ({
    key,
    header,
    align: 'end',
    render: (row) => (
      <span className={className}>
        <MoneyText amount={pick(row)} />
      </span>
    ),
  });
  const columns: DataColumn<KhataRow>[] = [
    {
      key: 'farmer',
      header: t('khata.farmer'),
      render: (row) => (
        <span className="grid gap-1">
          <Link to={`/khata/${row.farmerId}`} className="font-medium text-brand-700">
            {row.fullName}
          </Link>
          <span className="text-xs tabular-nums text-muted">{row.phone}</span>
        </span>
      ),
    },
    {
      key: 'village',
      header: t('farmers.village'),
      render: (row) => localizedName(row.villageName, row.villageNameHi, i18n.resolvedLanguage),
    },
    money('billed', t('farmers.billed'), (row) => row.totalBilled),
    money('paid', t('farmers.paid'), (row) => row.totalPaid),
    money('due', t('farmers.due'), (row) => row.balanceDue, 'font-semibold'),
    {
      key: 'open',
      header: '',
      render: (row) => (
        <Link
          to={`/khata/${row.farmerId}`}
          className={ui.secondary}
          aria-label={t('khata.openOf', { name: row.fullName })}
        >
          {t('khata.open')}
        </Link>
      ),
    },
  ];

  return (
    <section>
      <PageHeader title={t('khata.title')} icon={IndianRupee} description={t('khata.description')} />
      <div className={`${ui.card} mb-4 grid items-start gap-4 p-4 md:grid-cols-[2fr_1fr_1fr]`}>
        <SearchInput
          label={t('khata.search')}
          placeholder={t('khata.searchHint')}
          value={text}
          onChange={setText}
        />
        <VillagePicker label={t('farmers.village')} value={village} onChange={filterByVillage} />
        <SelectField
          label={t('khata.show')}
          value={owing ?? ''}
          options={[
            { value: '', label: t('khata.everyone') },
            { value: 'true', label: t('khata.owing') },
            { value: 'false', label: t('khata.clear') },
          ]}
          onChange={(event) => change('owing', event.target.value)}
        />
      </div>
      <DataTable
        columns={columns}
        rows={(result?.items ?? []).map((item) => ({ ...item, id: item.farmerId }))}
        isLoading={khata.isPending}
        error={
          khata.error ? (khata.error instanceof ApiError ? khata.error.message : t('table.error')) : undefined
        }
        onRetry={() => void khata.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={t(q || villageId || owing ? 'khata.noMatch' : 'khata.none')}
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
