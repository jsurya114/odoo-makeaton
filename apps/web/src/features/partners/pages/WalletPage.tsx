// A partner's wallet: what their machines earned from billed jobs, what has been paid out, and what is still owed.
// Every amount is calculated by the database (partner_wallet and partner_wallet_line views).
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Wallet as WalletIcon } from 'lucide-react';
import type { PayoutItem, WalletLine } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { DateText, MoneyText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { useMyPayouts, useWallet, useWalletLines } from '../partners.api';

type LineRow = WalletLine & { id: string };

export function WalletPage() {
  const { t, i18n } = useTranslation();
  const [linesPage, setLinesPage] = useState(1);
  const [payoutsPage, setPayoutsPage] = useState(1);
  const wallet = useWallet();
  const lines = useWalletLines(linesPage);
  const payouts = useMyPayouts(payoutsPage);

  useEffect(() => {
    document.title = `${t('partners.wallet')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  const errorText = (error: Error | null) =>
    error ? (error instanceof ApiError ? error.message : t('table.error')) : undefined;

  const lineColumns: DataColumn<LineRow>[] = [
    { key: 'date', header: t('partners.billDate'), render: (row) => <DateText date={row.issuedOn} /> },
    {
      key: 'job',
      header: t('partners.job'),
      render: (row) => (
        <span className="grid gap-1">
          <span className="font-medium">{row.machineCode}</span>
          <span className="text-xs text-muted">{`${row.invoiceNo} · ${row.description}`}</span>
        </span>
      ),
    },
    {
      key: 'bill',
      header: t('partners.billLine'),
      align: 'end',
      render: (row) => (
        <span className="grid gap-1">
          <MoneyText amount={row.lineAmount} />
          {row.machines > 1 && (
            <span className="text-xs text-muted">{t('partners.splitBetween', { count: row.machines })}</span>
          )}
        </span>
      ),
    },
    {
      key: 'share',
      header: t('partners.share'),
      align: 'end',
      render: (row) => `${Number(row.sharePercent)}%`,
    },
    {
      key: 'earned',
      header: t('partners.youEarned'),
      align: 'end',
      render: (row) => (
        <span className="font-semibold text-brand-700">
          <MoneyText amount={row.partnerAmount} />
        </span>
      ),
    },
  ];

  const payoutColumns: DataColumn<PayoutItem>[] = [
    { key: 'date', header: t('partners.paidOn'), render: (row) => <DateText date={row.paidOn} /> },
    { key: 'method', header: t('partners.method'), render: (row) => t(`partners.methods.${row.method}`) },
    { key: 'reference', header: t('partners.reference'), render: (row) => row.reference ?? '–' },
    {
      key: 'amount',
      header: t('partners.amount'),
      align: 'end',
      render: (row) => <MoneyText amount={row.amount} />,
    },
  ];

  const tiles: { key: string; label: string; value: ReactNode; tone?: string }[] = wallet.data
    ? [
        { key: 'earned', label: t('partners.earned'), value: <MoneyText amount={wallet.data.earned} /> },
        { key: 'paid', label: t('partners.paidOut'), value: <MoneyText amount={wallet.data.paidOut} /> },
        {
          key: 'balance',
          label: t('partners.balance'),
          value: <MoneyText amount={wallet.data.balance} />,
          tone: 'text-brand-700',
        },
      ]
    : [];

  return (
    <section className="grid gap-6">
      <PageHeader title={t('partners.wallet')} icon={WalletIcon} description={t('partners.walletHelp')} />
      {wallet.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(wallet.error)}
        </p>
      ) : (
        <dl className="grid gap-4 sm:grid-cols-3" aria-busy={wallet.isPending}>
          {tiles.map((tile) => (
            <div key={tile.key} className={`${ui.card} p-4 sm:p-6`}>
              <dt className="text-sm text-muted">{tile.label}</dt>
              <dd className={`mt-1 text-2xl font-semibold tabular-nums ${tile.tone ?? ''}`}>{tile.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="grid gap-3">
        <h2 className="text-lg font-semibold text-ink">{t('partners.earnings')}</h2>
        <DataTable
          columns={lineColumns}
          rows={(lines.data?.items ?? []).map((line) => ({
            ...line,
            id: `${line.invoiceLineId}-${line.machineCode}`,
          }))}
          isLoading={lines.isPending}
          error={errorText(lines.error)}
          onRetry={() => void lines.refetch()}
          retryLabel={t('common.retry')}
          loadingLabel={t('table.loading')}
          emptyLabel={t('partners.noEarnings')}
        />
        {lines.data && (
          <Pagination
            page={lines.data.page}
            pages={lines.data.pages}
            onPageChange={setLinesPage}
            previousLabel={t('common.previous')}
            nextLabel={t('common.next')}
            pageLabel={t('common.page', { current: lines.data.page, total: lines.data.pages })}
            navigationLabel={t('partners.earnings')}
          />
        )}
      </div>

      <div className="grid gap-3">
        <h2 className="text-lg font-semibold text-ink">{t('partners.payouts')}</h2>
        <DataTable
          columns={payoutColumns}
          rows={payouts.data?.items ?? []}
          isLoading={payouts.isPending}
          error={errorText(payouts.error)}
          onRetry={() => void payouts.refetch()}
          retryLabel={t('common.retry')}
          loadingLabel={t('table.loading')}
          emptyLabel={t('partners.noPayouts')}
        />
        {payouts.data && (
          <Pagination
            page={payouts.data.page}
            pages={payouts.data.pages}
            onPageChange={setPayoutsPage}
            previousLabel={t('common.previous')}
            nextLabel={t('common.next')}
            pageLabel={t('common.page', { current: payouts.data.page, total: payouts.data.pages })}
            navigationLabel={t('partners.payouts')}
          />
        )}
      </div>
    </section>
  );
}
