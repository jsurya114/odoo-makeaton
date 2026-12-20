// Records what a farmer paid by cash or UPI against their khata. Used for a finished job's bill and on the khata.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { paymentCreateSchema, type PaymentCreateInput } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useRecordPayment } from '../billing.api';

const FIELDS = ['amount', 'method', 'reference'] as const;

/** What is typed in the form; the shared schema reads it into a PaymentCreateInput. */
type PaymentFormValues = {
  farmerId: unknown;
  amount: string;
  method: PaymentCreateInput['method'];
  reference?: string | undefined;
};

type PaymentFormProps = {
  farmerId: number;
  /** Filled in to start with. Editable, because a payment goes to the farmer's khata and may be any part of it. */
  amount: string;
  /** Called once the payment is saved, for a form inside a panel that then closes. */
  onSaved?: () => void;
};

export function PaymentForm({ farmerId, amount, onSaved }: PaymentFormProps) {
  const { t } = useTranslation();
  const record = useRecordPayment();
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<PaymentFormValues, unknown, PaymentCreateInput>({
    resolver: zodResolver(paymentCreateSchema),
    defaultValues: { farmerId, amount, method: 'cash', reference: '' },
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
      onSaved?.();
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
