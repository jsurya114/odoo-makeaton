// The bill for one finished job as the farmer sees it, with what they owe in all and the way to pay it.
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { DateText, MoneyText } from '../../../components/common/FormattedValue';
import { ui } from '../../../lib/ui';
import { useMyBill, useMyDue } from '../payment-claims.api';
import { DueSummary } from './DueSummary';

export function MyBill({ invoiceId }: { invoiceId: number }) {
  const { t } = useTranslation();
  const bill = useMyBill(invoiceId);
  const due = useMyDue();

  if (bill.isPending)
    return (
      <p role="status" className="text-sm text-muted">
        {t('common.loading')}
      </p>
    );
  if (!bill.data)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
        <p>{t('common.error')}</p>
        <button type="button" className={ui.secondary} onClick={() => void bill.refetch()}>
          {t('common.retry')}
        </button>
      </div>
    );
  return (
    <section aria-labelledby="bill-title" className={`${ui.card} grid gap-4 p-5`}>
      <div>
        <h2 id="bill-title" className="text-lg font-bold">
          {t('pay.bill')}
        </h2>
        <p className="text-sm text-muted">
          {t('pay.billNumber', { number: bill.data.invoiceNo })} · {t('pay.payBy')}{' '}
          <DateText date={bill.data.dueOn} />
        </p>
      </div>
      <ul className="divide-y divide-line text-sm">
        {bill.data.lines.map((line) => (
          <li key={line.id} className="flex justify-between gap-4 py-2">
            <span className="min-w-0">{line.description}</span>
            <span className="shrink-0 font-medium">
              <MoneyText amount={line.amount} />
            </span>
          </li>
        ))}
        <li className="flex justify-between gap-4 py-3 text-base font-bold">
          <span>{t('pay.total')}</span>
          <MoneyText amount={bill.data.total} />
        </li>
      </ul>
      {due.data && <DueSummary due={due.data} />}
      {due.data && Number(due.data.payable) > 0 && (
        <Link to="/my/payments" className={`${ui.primary} min-h-12 text-base`}>
          {t('pay.payNow')}
        </Link>
      )}
    </section>
  );
}
