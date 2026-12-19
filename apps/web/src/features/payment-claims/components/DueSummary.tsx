// What the farmer owes in all, how much of it the office is checking, and what is left to pay.
import { useTranslation } from 'react-i18next';
import type { PayableDue } from '@dharti/shared';
import { MoneyText } from '../../../components/common/FormattedValue';

export function DueSummary({ due }: { due: PayableDue }) {
  const { t } = useTranslation();
  // A farmer who paid ahead has a balance below zero: they owe nothing.
  const owed = Number(due.balanceDue) > 0 ? due.balanceDue : '0';
  return (
    <dl className="grid gap-2 rounded-2xl bg-canvas p-4 text-sm">
      <div className="flex justify-between gap-4">
        <dt className="text-muted">{t('pay.due')}</dt>
        <dd className="font-medium">
          <MoneyText amount={owed} />
        </dd>
      </div>
      {Number(due.pending) > 0 && (
        <div className="flex justify-between gap-4">
          <dt className="text-muted">{t('pay.waiting')}</dt>
          <dd className="font-medium">
            <MoneyText amount={due.pending} />
          </dd>
        </div>
      )}
      <div className="flex justify-between gap-4 text-base">
        <dt className="font-semibold">{t('pay.left')}</dt>
        <dd className="font-bold">
          <MoneyText amount={due.payable} />
        </dd>
      </div>
    </dl>
  );
}
