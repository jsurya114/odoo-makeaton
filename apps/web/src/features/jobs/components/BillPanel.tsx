// After the farmer confirmed: bill the job, then record what the farmer paid (cash or UPI). The khata line shows
// what the farmer still owes, so staff can see when nothing is due.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { paymentCreateSchema, type JobCardItem, type PaymentCreateInput } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { MoneyText } from '../../../components/common/FormattedValue';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { todayInIndia } from '../../../lib/today';
import { ui } from '../../../lib/ui';
import { useCreateInvoice, useInvoice, useKhata, useRecordPayment } from '../../billing/billing.api';

const FIELDS = ['amount', 'method', 'reference'] as const;

/** What is typed in the form; the shared schema reads it into a PaymentCreateInput. */
type PaymentFormValues = {
  farmerId: unknown;
  amount: string;
  method: PaymentCreateInput['method'];
  reference?: string | undefined;
};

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
              <PaymentForm farmerId={card.farmerId} total={invoice.data.total} />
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

/** What the farmer handed over for this bill. Payments go to the farmer's khata, which is why the amount is editable. */
function PaymentForm({ farmerId, total }: { farmerId: number; total: string }) {
  const { t } = useTranslation();
  const record = useRecordPayment();
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<PaymentFormValues, unknown, PaymentCreateInput>({
    resolver: zodResolver(paymentCreateSchema),
    defaultValues: { farmerId, amount: total, method: 'cash', reference: '' },
  });
  const { errors } = form.formState;
  const upi = useWatch({ control: form.control, name: 'method' }) === 'upi';

  async function submit(values: PaymentCreateInput) {
    setFormError(null);
    setSaved(false);
    try {
      await record.mutateAsync({ ...values, reference: values.reference || undefined });
      setSaved(true);
      form.reset({ ...values, reference: '' });
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <h3 className="font-semibold">{t('review.recordPayment')}</h3>
      {saved && (
        <p role="status" className="rounded-xl bg-status-success-bg p-3 text-sm font-medium text-brand-700">
          {t('review.paymentSaved')}
        </p>
      )}
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <FormField
        label={t('review.amount')}
        inputMode="decimal"
        autoComplete="off"
        error={errors.amount?.message}
        {...form.register('amount')}
      />
      <SelectField
        label={t('review.method')}
        options={[
          { value: 'cash', label: t('review.cash') },
          { value: 'upi', label: t('review.upi') },
        ]}
        error={errors.method?.message}
        {...form.register('method')}
      />
      {upi && (
        <FormField
          label={t('review.upiReference')}
          autoComplete="off"
          error={errors.reference?.message}
          {...form.register('reference')}
        />
      )}
      <button type="submit" disabled={record.isPending} className={ui.primary}>
        {record.isPending ? t('common.saving') : t('review.savePayment')}
      </button>
    </form>
  );
}
