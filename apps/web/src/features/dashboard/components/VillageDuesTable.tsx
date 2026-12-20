// What farmers owe today, by village, the largest amount first: where to send someone after the mandi.
import { useTranslation } from 'react-i18next';
import type { UseQueryResult } from '@tanstack/react-query';
import type { PageResult, VillageDues } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { MoneyText } from '../../../components/common/FormattedValue';
import { Pagination } from '../../../components/common/Pagination';
import { ApiError } from '../../../lib/api-client';
import { localizedName } from '../../../lib/localized';

export function VillageDuesTable({
  dues,
  onPageChange,
}: {
  dues: UseQueryResult<PageResult<VillageDues>>;
  onPageChange: (page: number) => void;
}) {
  const { t, i18n } = useTranslation();

  const columns: DataColumn<VillageDues>[] = [
    {
      key: 'village',
      header: t('farmers.village'),
      render: (row) => localizedName(row.name, row.nameHi, i18n.resolvedLanguage),
    },
    {
      key: 'farmers',
      header: t('dashboard.farmersOwing'),
      align: 'end',
      render: (row) => <span className="tabular-nums">{row.farmersOwing}</span>,
    },
    {
      key: 'amount',
      header: t('dashboard.amountOwed'),
      align: 'end',
      render: (row) => (
        <span className="font-semibold text-warning">
          <MoneyText amount={row.amountOwed} />
        </span>
      ),
    },
  ];

  const result = dues.data;
  return (
    <section aria-labelledby="dues-title" className="grid gap-4">
      <h2 id="dues-title" className="text-lg font-semibold">
        {t('dashboard.duesByVillage')}
      </h2>
      <DataTable
        columns={columns}
        rows={result?.items ?? []}
        isLoading={dues.isPending}
        error={
          dues.error ? (dues.error instanceof ApiError ? dues.error.message : t('table.error')) : undefined
        }
        onRetry={() => void dues.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={t('dashboard.noDues')}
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
