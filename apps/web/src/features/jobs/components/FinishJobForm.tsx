// Finishes a job: end meter reading, area covered, and any time the machine was stuck, with the reason.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleCheck } from 'lucide-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  jobCardFinishSchema,
  type JobCardFinishInput,
  type JobCardItem,
  type OperatorJob,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { useFinishJob } from '../jobs.api';

type Values = {
  hourMeterEnd: unknown;
  endedAt?: string | undefined;
  areaCoveredAcres: unknown;
  downtimeMinutes?: unknown;
  downtimeReason?: string | undefined;
};
const FIELDS = ['hourMeterEnd', 'areaCoveredAcres', 'downtimeMinutes', 'downtimeReason'] as const;

export function FinishJobForm({ job, card }: { job: OperatorJob; card: JobCardItem }) {
  const { t } = useTranslation();
  const finish = useFinishJob(card.id);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values, unknown, JobCardFinishInput>({
    resolver: zodResolver(jobCardFinishSchema),
    defaultValues: { hourMeterEnd: '', areaCoveredAcres: '', downtimeMinutes: '0', downtimeReason: '' },
  });
  const { errors } = form.formState;

  async function submit(values: JobCardFinishInput) {
    setFormError(null);
    try {
      await finish.mutateAsync({
        ...values,
        // A blank reason is "no reason", not an empty text the database would have to read.
        ...(values.downtimeReason ? {} : { downtimeReason: undefined }),
      });
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <p className="text-sm text-muted">{t('jobs.startedAt', { reading: card.hourMeterStart })}</p>
      <FormField
        label={t('jobs.meterEnd')}
        inputMode="decimal"
        autoComplete="off"
        error={errors.hourMeterEnd?.message}
        {...form.register('hourMeterEnd')}
      />
      <FormField
        label={t('jobs.areaCovered')}
        inputMode="decimal"
        autoComplete="off"
        hint={t('jobs.areaBooked', { acres: job.areaAcres })}
        error={errors.areaCoveredAcres?.message}
        {...form.register('areaCoveredAcres')}
      />
      <FormField
        label={t('jobs.stuckMinutes')}
        inputMode="numeric"
        autoComplete="off"
        error={errors.downtimeMinutes?.message}
        {...form.register('downtimeMinutes')}
      />
      <FormField
        label={t('jobs.stuckReason')}
        autoComplete="off"
        error={errors.downtimeReason?.message}
        {...form.register('downtimeReason')}
      />
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <button
        type="submit"
        disabled={finish.isPending}
        className="inline-flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-brand-700 px-5 text-xl font-bold text-white shadow-button transition hover:bg-brand-800 active:translate-y-px disabled:opacity-60"
      >
        {!finish.isPending && <CircleCheck className="size-6" aria-hidden />}
        {finish.isPending ? t('common.saving') : t('jobs.finish')}
      </button>
    </form>
  );
}
