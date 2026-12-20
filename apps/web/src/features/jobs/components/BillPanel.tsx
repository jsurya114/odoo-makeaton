// After the farmer confirmed: bill the job, then record what the farmer paid (cash or UPI). The khata line shows
// what the farmer still owes, so staff can see when nothing is due.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { JobCardItem } from '@dharti/shared';
import { MoneyText } from '../../../components/common/FormattedValue';
import { ApiError } from '../../../lib/api-client';
import { todayInIndia } from '../../../lib/today';
import { ui } from '../../../lib/ui';
import { useCreateInvoice, useInvoice, useKhata } from '../../billing/billing.api';
import { PaymentForm } from '../../billing/components/PaymentForm';

export function BillPanel({ card }: { card: JobCardItem }) {
  const { t } = useTranslation();
  const createInvoice = useCreateInvoice();
  const invoice = useInvoice(card.invoiceId);
  const khata = useKhata(card.farmerId);
  const [message, setMessage] = useState<string | null>(null);
  // Once the khata shows nothing due there is nothing left to record, and a second tap would pay twice.
  const settled = khata.data !== undefined && Number(khata.data.balanceDue) === 0;

  async function bill() {
    setMessage(null);
    try {
      // Payment is due the day the bill is made; the khata shows the farmer's older dues.
      await createInvoice.mutateAsync({
        farmerId: card.farmerId,
        jobCardIds: [card.id],
        dueOn: todayInIndia(),
      });
    } catch (error: unknown) {
      setMessage(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <div className="grid gap-4">
      <h2 className="text-lg font-bold">{t('review.billing')}</h2>
      {card.invoiceId === null ? (
        <>
          <p className="text-sm text-muted">{t('review.notBilled')}</p>
          <button type="button" disabled={createInvoice.isPending} className={ui.primary} onClick={bill}>
            {createInvoice.isPending ? t('common.saving') : t('review.createBill')}
          </button>
        </>
      ) : (
        <>
          {invoice.data && (
            <p className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-canvas p-3 text-sm">
              <span className="font-medium">
                {t('review.billNumber', { number: invoice.data.invoiceNo })}
              </span>
              <span className="font-bold">
                <MoneyText amount={invoice.data.total} />
              </span>
            </p>
          )}
          {invoice.isError && (
            <p role="alert" className="text-sm text-danger">
              {t('common.error')}
            </p>
          )}
          {invoice.data &&
            (settled ? (
              <p
                role="status"
                className="rounded-xl bg-status-success-bg p-3 text-sm font-medium text-brand-700"
              >
                {t('review.paid')}
              </p>
            ) : (
              <PaymentForm farmerId={card.farmerId} amount={invoice.data.total} />
            ))}
        </>
      )}
      {khata.data && (
        <p className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm">
          <span className="text-muted">{t('review.farmerDue')}</span>
          <span className="font-semibold">
            {Number(khata.data.balanceDue) === 0 ? (
              t('review.nothingDue')
            ) : (
              <MoneyText amount={khata.data.balanceDue} />
            )}
          </span>
        </p>
      )}
      {message && (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      )}
    </div>
  );
}
