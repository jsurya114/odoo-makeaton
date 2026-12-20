// One farmer's khata: what is due, the bills behind it, what was paid, a new payment and a reminder.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { HandCoins } from 'lucide-react';
import { Drawer } from '../../../components/common/Drawer';
import { PageHeader } from '../../../components/common/PageHeader';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { localizedName } from '../../../lib/localized';
import { ui } from '../../../lib/ui';
import { KhataCard } from '../../farmers/components/KhataCard';
import { useKhata } from '../billing.api';
import { BillsSection } from '../components/BillsSection';
import { PaymentForm } from '../components/PaymentForm';
import { PaymentsSection } from '../components/PaymentsSection';
import { RemindButton } from '../components/RemindButton';

export function KhataPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const farmerId = Number(useParams().farmerId);
  const { data: khata, error, isPending, refetch } = useKhata(farmerId);
  const [isPaying, setPaying] = useState(false);

  useEffect(() => {
    document.title = `${khata?.fullName ?? t('khata.title')} · ${t('app.name')}`;
  }, [khata?.fullName, t, i18n.resolvedLanguage]);

  const back = { to: '/khata', label: t('khata.title') };
  if (isPending)
    return (
      <p role="status" className="text-sm text-muted">
        {t('common.loading')}
      </p>
    );
  if (!khata) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <section>
        <PageHeader title={t('khata.notFound')} backTo={back} />
        <div role="alert" className="grid justify-items-start gap-3 text-sm text-danger">
          <p>{notFound ? t('khata.notFoundText') : t('common.error')}</p>
          {!notFound && (
            <button type="button" className={ui.secondary} onClick={() => void refetch()}>
              {t('common.retry')}
            </button>
          )}
        </div>
      </section>
    );
  }

  const owes = Number(khata.balanceDue) > 0;
  return (
    <section className="grid gap-6">
      <PageHeader
        title={khata.fullName}
        backTo={back}
        description={`${localizedName(khata.villageName, khata.villageNameHi, i18n.resolvedLanguage)} · ${khata.phone}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Link to={`/farmers/${khata.farmerId}`} className={ui.secondary}>
              {t('khata.profile')}
            </Link>
            {owes && (
              <RemindButton
                target={{ kind: 'dues', farmerId: khata.farmerId }}
                label={t('khata.remindDues')}
              />
            )}
            <button type="button" className={ui.primary} onClick={() => setPaying(true)}>
              <HandCoins className="size-4" aria-hidden />
              {t('khata.recordPayment')}
            </button>
          </div>
        }
      />
      <KhataCard khata={khata} />
      <BillsSection farmerId={khata.farmerId} />
      <PaymentsSection farmerId={khata.farmerId} />
      <Drawer open={isPaying} title={khata.fullName} onClose={() => setPaying(false)}>
        <PaymentForm
          farmerId={khata.farmerId}
          amount={owes ? khata.balanceDue : ''}
          onSaved={() => {
            setPaying(false);
            toast.show('success', t('khata.paymentSaved'));
          }}
        />
      </Drawer>
    </section>
  );
}
