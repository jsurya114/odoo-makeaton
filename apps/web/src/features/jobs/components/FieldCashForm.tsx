// Cash the operator took from the farmer on site. It stays with the operator until the office receives it.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { fieldCashSchema, type JobCardItem } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { useRecordCash } from '../jobs.api';

const amountOnly = fieldCashSchema.pick({ amount: true });
type Values = { amount: unknown };
type Valid = { amount: string };

export function FieldCashForm({ card }: { card: JobCardItem }) {
  const { t } = useTranslation();
  const record = useRecordCash();
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const form = useForm<Values, unknown, Valid>({
    resolver: zodResolver(amountOnly),
    defaultValues: { amount: '' },
  });

  async function submit(values: Valid) {
    setMessage(null);
    try {
      await record.mutateAsync({ jobCardId: card.id, amount: values.amount });
      form.reset({ amount: '' });
      setMessage({ text: t('jobs.cashSaved'), failed: false });
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, ['amount']))
        setMessage({ text: error instanceof ApiError ? error.message : t('common.error'), failed: true });
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <h2 className="text-lg font-bold">{t('jobs.cash')}</h2>
      <p className="text-sm text-muted">{t('jobs.cashHelp')}</p>
      <FormField
        id="cash-amount"
        label={t('jobs.cashAmount')}
        inputMode="decimal"
        autoComplete="off"
        error={form.formState.errors.amount?.message}
        {...form.register('amount')}
      />
      <button
        type="submit"
        disabled={record.isPending}
        className="min-h-12 rounded-xl border border-brand-600 bg-surface transition hover:bg-brand-50 px-5 font-semibold text-brand-700 disabled:opacity-60"
      >
        {record.isPending ? t('common.saving') : t('jobs.cashSave')}
      </button>
      {message && (
        <p
          role={message.failed ? 'alert' : 'status'}
          className={`text-sm ${message.failed ? 'text-danger' : 'text-brand-700'}`}
        >
          {message.text}
        </p>
      )}
    </form>
  );
}
