// A farmer's bills, newest first. Each opens the printable bill in a new tab.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Printer } from 'lucide-react';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { DateText, MoneyText } from '../../../components/common/FormattedValue';
import { Pagination } from '../../../components/common/Pagination';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { useFarmerBills, type BillRow } from '../billing.api';

export function BillsSection({ farmerId }: { farmerId: number }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const bills = useFarmerBills(farmerId, page);
  const result = bills.data;

  const columns: DataColumn<BillRow>[] = [
    {
      key: 'bill',
      header: t('khata.bill'),
      render: (row) => <span className="font-medium tabular-nums">{row.invoiceNo}</span>,
    },
    { key: 'issued', header: t('khata.issued'), render: (row) => <DateText date={row.issuedOn} /> },
    { key: 'due', header: t('khata.dueOn'), render: (row) => <DateText date={row.dueOn} /> },
    {
      key: 'amount',
      header: t('khata.amount'),
      align: 'end',
      render: (row) => <MoneyText amount={row.total} />,
    },
    {
      key: 'print',
      header: '',
      render: (row) => (
        <a
          className={ui.secondary}
          href={`/api/invoices/${row.id}/print`}
          target="_blank"
          rel="noreferrer"
          aria-label={t('khata.printOf', { number: row.invoiceNo })}
        >
          <Printer className="size-4" aria-hidden />
          {t('khata.print')}
        </a>
      ),
    },
  ];

  return (
    <section aria-labelledby="khata-bills">
      <h2 id="khata-bills" className="mb-3 text-lg font-bold">
        {t('khata.bills')}
      </h2>
      <DataTable
        columns={columns}
        rows={result?.items ?? []}
        isLoading={bills.isPending}
        error={
          bills.error ? (bills.error instanceof ApiError ? bills.error.message : t('table.error')) : undefined
        }
        onRetry={() => void bills.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={t('khata.noBills')}
      />
      {result && (
        <Pagination
          page={result.page}
          pages={result.pages}
          onPageChange={setPage}
          previousLabel={t('common.previous')}
          nextLabel={t('common.next')}
          pageLabel={t('common.page', { current: result.page, total: result.pages })}
          navigationLabel={t('common.pagination')}
        />
      )}
    </section>
  );
}
