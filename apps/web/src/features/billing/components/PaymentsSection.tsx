// What a farmer has paid, newest first. The API sends cursor pages, so older payments load on request.
import { useTranslation } from 'react-i18next';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { InstantDateText, MoneyText } from '../../../components/common/FormattedValue';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { useFarmerReceipts, type ReceiptRow } from '../billing.api';

export function PaymentsSection({ farmerId }: { farmerId: number }) {
  const { t } = useTranslation();
  const receipts = useFarmerReceipts(farmerId);

  const columns: DataColumn<ReceiptRow>[] = [
    {
      key: 'received',
      header: t('khata.receivedOn'),
      render: (row) => <InstantDateText at={row.receivedAt} />,
    },
    {
      key: 'method',
      header: t('khata.method'),
      render: (row) => (
        <span className="grid gap-1">
          <span>{t(`khata.methods.${row.method}`)}</span>
          {row.reference && <span className="break-all text-xs text-muted">{row.reference}</span>}
        </span>
      ),
    },
    { key: 'by', header: t('khata.receivedBy'), render: (row) => row.receivedByName },
    {
      key: 'amount',
      header: t('khata.amount'),
      align: 'end',
      render: (row) => <MoneyText amount={row.amount} />,
    },
  ];

  return (
    <section aria-labelledby="khata-payments">
      <h2 id="khata-payments" className="mb-3 text-lg font-bold">
        {t('khata.payments')}
      </h2>
      <DataTable
        columns={columns}
        rows={receipts.data?.pages.flatMap((page) => page.items) ?? []}
        isLoading={receipts.isPending}
        error={
          receipts.error
            ? receipts.error instanceof ApiError
              ? receipts.error.message
              : t('table.error')
            : undefined
        }
        onRetry={() => void receipts.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={t('khata.noPayments')}
      />
      {receipts.hasNextPage && (
        <button
          type="button"
          className={`${ui.secondary} mt-4`}
          disabled={receipts.isFetchingNextPage}
          onClick={() => void receipts.fetchNextPage()}
        >
          {receipts.isFetchingNextPage ? t('common.loading') : t('khata.more')}
        </button>
      )}
    </section>
  );
}
