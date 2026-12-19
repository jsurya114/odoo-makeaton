// The owner or staff record money paid to a partner. The API refuses more than the partner is owed.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import {
  PAYMENT_METHODS,
  payoutCreateSchema,
  todayInIst,
  type PartnerSummary,
  type PayoutCreateInput,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { MoneyText } from '../../../components/common/FormattedValue';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useRecordPayout } from '../partners.api';

type Values = { amount: unknown; paidOn: string; method: PayoutCreateInput['method']; reference?: unknown };
const FIELDS = ['amount', 'paidOn', 'method', 'reference'] as const;

export function PayoutForm({ partner, onSaved }: { partner: PartnerSummary; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const record = useRecordPayout(partner.id);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values, unknown, PayoutCreateInput>({
    resolver: zodResolver(payoutCreateSchema),
    defaultValues: { amount: '', paidOn: todayInIst(), method: 'upi', reference: '' },
  });
  const { errors } = form.formState;
  const method = useWatch({ control: form.control, name: 'method' });

  async function submit(values: PayoutCreateInput) {
    setFormError(null);
    try {
      await record.mutateAsync(values);
      toast.show('success', t('partners.payoutSaved'));
      onSaved();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <div className="grid gap-1 rounded-xl border border-line bg-canvas p-4 text-sm">
        <span className="font-medium">{partner.fullName}</span>
        <span className="text-muted">
          {t('partners.owed')} <MoneyText amount={partner.balance} />
          {partner.upiId && ` · ${partner.upiId}`}
        </span>
      </div>
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={t('partners.amount')}
          inputMode="decimal"
          autoComplete="off"
          error={errors.amount?.message}
          {...form.register('amount')}
        />
        <FormField
          label={t('partners.paidOn')}
          type="date"
          error={errors.paidOn?.message}
          {...form.register('paidOn')}
        />
      </div>
      <SelectField
        label={t('partners.method')}
        error={errors.method?.message}
        options={PAYMENT_METHODS.map((value) => ({ value, label: t(`partners.methods.${value}`) }))}
        {...form.register('method')}
      />
      {method !== 'cash' && (
        <FormField
          label={t('partners.reference')}
          autoComplete="off"
          error={errors.reference?.message}
          {...form.register('reference')}
        />
      )}
      <button type="submit" disabled={record.isPending} className={ui.primary}>
        {record.isPending ? t('common.saving') : t('partners.savePayout')}
      </button>
    </form>
  );
}
