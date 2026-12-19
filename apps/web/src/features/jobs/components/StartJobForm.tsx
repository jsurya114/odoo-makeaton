// Starts a job: the operator reads the hour meter on the machine and taps Start.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { jobCardStartSchema, type OperatorJob } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { showServerErrors } from '../../../lib/form-errors';
import { ApiError } from '../../../lib/api-client';
import { useStartJob } from '../jobs.api';

const meterOnly = jobCardStartSchema.pick({ hourMeterStart: true });
/** What the form holds while typing (the shared schema reads text or numbers) and what it gives once valid. */
type Values = { hourMeterStart: unknown };
type Valid = { hourMeterStart: string };

export function StartJobForm({ job }: { job: OperatorJob }) {
  const { t } = useTranslation();
  const start = useStartJob();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values, unknown, Valid>({
    resolver: zodResolver(meterOnly),
    defaultValues: { hourMeterStart: '' },
  });

  async function submit(values: Valid) {
    setFormError(null);
    try {
      await start.mutateAsync({ bookingId: job.bookingId, hourMeterStart: values.hourMeterStart });
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, ['hourMeterStart']))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <FormField
        label={t('jobs.meterStart')}
        inputMode="decimal"
        autoComplete="off"
        hint={t('jobs.meterNow', { reading: job.machineEngineHours })}
        error={form.formState.errors.hourMeterStart?.message}
        {...form.register('hourMeterStart')}
      />
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <button
        type="submit"
        disabled={start.isPending}
        className="min-h-14 rounded-lg bg-brand-600 px-5 text-lg font-semibold text-white disabled:opacity-60"
      >
        {start.isPending ? t('common.saving') : t('jobs.start')}
      </button>
    </form>
  );
}
