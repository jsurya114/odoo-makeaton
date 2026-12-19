// A farmer's khata at a glance: billed, paid and what is still due.
import { useTranslation } from 'react-i18next';
import type { FarmerProfile } from '@dharti/shared';
import { DateText, MoneyText } from '../../../components/common/FormattedValue';

export function KhataCard({ khata }: { khata: FarmerProfile['khata'] }) {
  const { t } = useTranslation();
  const due = Number(khata.balanceDue) > 0;
  return (
    <section aria-labelledby="khata-title" className="rounded-card border border-line bg-surface p-6">
      <h2 id="khata-title" className="mb-4 text-lg font-semibold">
        {t('farmers.khata')}
      </h2>
      <dl className="grid grid-cols-3 gap-4 text-sm">
        <div>
          <dt className="text-muted">{t('farmers.billed')}</dt>
          <dd className="mt-1 text-base font-medium">
            <MoneyText amount={khata.totalBilled} />
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t('farmers.paid')}</dt>
          <dd className="mt-1 text-base font-medium">
            <MoneyText amount={khata.totalPaid} />
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t('farmers.due')}</dt>
          <dd className={`mt-1 text-base font-semibold ${due ? 'text-warning' : 'text-brand-700'}`}>
            <MoneyText amount={khata.balanceDue} />
          </dd>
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
