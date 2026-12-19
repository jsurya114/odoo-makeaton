// The diesel log: litres, what it cost, and the engine hours at the fill, for the machine of this job.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { fuelFillSchema, type JobCardItem } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { useLogFuel } from '../jobs.api';

const fillOnly = fuelFillSchema.pick({ litres: true, amount: true, engineHoursAtFill: true });
type Values = { litres: unknown; amount: unknown; engineHoursAtFill: unknown };
type Valid = { litres: string; amount: string; engineHoursAtFill: string };
const FIELDS = ['litres', 'amount', 'engineHoursAtFill'] as const;

export function FuelForm({ card }: { card: JobCardItem }) {
  const { t } = useTranslation();
  const log = useLogFuel();
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const form = useForm<Values, unknown, Valid>({
    resolver: zodResolver(fillOnly),
    defaultValues: { litres: '', amount: '', engineHoursAtFill: card.hourMeterEnd ?? card.hourMeterStart },
  });
  const { errors } = form.formState;

  async function submit(values: Valid) {
    setMessage(null);
    try {
      await log.mutateAsync({ ...values, machineId: card.machineId, jobCardId: card.id });
      form.reset({ litres: '', amount: '', engineHoursAtFill: values.engineHoursAtFill });
      setMessage({ text: t('jobs.fuelSaved'), failed: false });
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setMessage({ text: error instanceof ApiError ? error.message : t('common.error'), failed: true });
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <h2 className="text-lg font-bold">{t('jobs.fuel')}</h2>
      <p className="text-sm text-muted">{t('jobs.fuelHelp', { code: card.machineCode })}</p>
      <FormField
        label={t('jobs.litres')}
        inputMode="decimal"
        autoComplete="off"
        error={errors.litres?.message}
        {...form.register('litres')}
      />
      <FormField
        id="fuel-amount"
        label={t('jobs.fuelCost')}
        inputMode="decimal"
        autoComplete="off"
        error={errors.amount?.message}
        {...form.register('amount')}
      />
      <FormField
        label={t('jobs.engineHoursAtFill')}
        inputMode="decimal"
        autoComplete="off"
        error={errors.engineHoursAtFill?.message}
        {...form.register('engineHoursAtFill')}
      />
      <button
        type="submit"
        disabled={log.isPending}
        className="min-h-12 rounded-xl border border-brand-600 bg-surface transition hover:bg-brand-50 px-5 font-semibold text-brand-700 disabled:opacity-60"
      >
        {log.isPending ? t('common.saving') : t('jobs.fuelSave')}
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
