// A farmer's khata at a glance: billed, paid and what is still due.
import { useTranslation } from 'react-i18next';
import { HandCoins, ReceiptText, Wallet } from 'lucide-react';
import type { FarmerProfile } from '@dharti/shared';
import { DateText, MoneyText } from '../../../components/common/FormattedValue';

export function KhataCard({ khata }: { khata: FarmerProfile['khata'] }) {
  const { t } = useTranslation();
  const due = Number(khata.balanceDue) > 0;
  return (
    <section
      aria-labelledby="khata-title"
      className="rounded-card border border-line bg-surface shadow-card p-6 shadow-card"
    >
      <h2 id="khata-title" className="mb-4 text-lg font-bold">
        {t('farmers.khata')}
      </h2>
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-2xl bg-canvas p-4">
          <ReceiptText className="size-6 text-brand-600" aria-hidden />
          <div>
            <dt className="text-muted">{t('farmers.billed')}</dt>
            <dd className="mt-0.5 text-lg font-bold tabular-nums">
              <MoneyText amount={khata.totalBilled} />
            </dd>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl bg-brand-50/60 p-4">
          <Wallet className="size-6 text-brand-600" aria-hidden />
          <div>
            <dt className="text-muted">{t('farmers.paid')}</dt>
            <dd className="mt-0.5 text-lg font-bold tabular-nums">
              <MoneyText amount={khata.totalPaid} />
            </dd>
          </div>
        </div>
        <div className={`flex items-center gap-3 rounded-2xl p-4 ${due ? 'bg-gold-50' : 'bg-brand-50'}`}>
          <HandCoins className={`size-6 ${due ? 'text-gold-700' : 'text-brand-600'}`} aria-hidden />
          <div>
            <dt className="text-muted">{t('farmers.due')}</dt>
            <dd
              className={`mt-0.5 text-lg font-bold tabular-nums ${due ? 'text-gold-700' : 'text-brand-700'}`}
            >
              <MoneyText amount={khata.balanceDue} />
            </dd>
          </div>
        </div>
      </dl>
      {khata.oldestDueOn && due && (
        <p className="mt-4 text-sm text-muted">
          {t('farmers.oldestDue')} <DateText date={khata.oldestDueOn} />
        </p>
      )}
    </section>
  );
}
