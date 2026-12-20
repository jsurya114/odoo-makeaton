// Finishes a job: end meter reading, area covered, and any time the machine was stuck, with the reason.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleCheck } from 'lucide-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { jobCardFinishSchema, type JobCardFinishInput, type OperatorJob } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { useFinishJob } from '../jobs.api';
import { draftStore, offlineSession, type FinishDraft } from '../offline/offline.db';
import { isNetworkError } from '../offline/use-offline';

type Values = {
  hourMeterEnd: unknown;
  endedAt?: string | undefined;
  areaCoveredAcres: unknown;
  downtimeMinutes?: unknown;
  downtimeReason?: string | undefined;
};
const FIELDS = ['hourMeterEnd', 'areaCoveredAcres', 'downtimeMinutes', 'downtimeReason'] as const;

type FinishJobFormProps = {
  job: OperatorJob;
  hourMeterStart: string;
  /** The job card on the server, or null when the start is still waiting on the phone to be sent. */
  cardId: number | null;
};

export function FinishJobForm({ job, hourMeterStart, cardId }: FinishJobFormProps) {
  const { t } = useTranslation();
  const finish = useFinishJob(cardId ?? 0);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const form = useForm<Values, unknown, JobCardFinishInput>({
    resolver: zodResolver(jobCardFinishSchema),
    defaultValues: { hourMeterEnd: '', areaCoveredAcres: '', downtimeMinutes: '0', downtimeReason: '' },
  });
  const { errors } = form.formState;

  async function submit(values: JobCardFinishInput) {
    setFormError(null);
    const session = offlineSession();
    // One payload per tap, used for the request and for the draft alike. The time is the moment of the tap, so a
    // finish sent later still records when the work ended, and one whose answer was lost is sent again unchanged.
    // The reason is kept only when there was stuck time, which is what the API stores.
    const payload: FinishDraft = {
      hourMeterEnd: values.hourMeterEnd,
      endedAt: new Date().toISOString(),
      areaCoveredAcres: values.areaCoveredAcres,
      downtimeMinutes: values.downtimeMinutes,
      ...(values.downtimeMinutes > 0 && values.downtimeReason
        ? { downtimeReason: values.downtimeReason }
        : {}),
    };
    const saveOnPhone = async () => {
      try {
        const kept = await draftStore.save(session, job.bookingId, {
          ...(cardId === null ? {} : { cardId }),
          finish: payload,
        });
        if (kept) setSaved(true);
        else setFormError(t('common.error'));
      } catch {
        setFormError(t('common.error'));
      }
    };
    if (cardId === null || !navigator.onLine) return saveOnPhone();
    try {
      await finish.mutateAsync(payload);
    } catch (error: unknown) {
      if (isNetworkError(error)) return saveOnPhone();
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  if (saved)
    return (
      <p role="status" className="text-sm font-medium text-brand-700">
        {t('jobs.savedOnPhone')}
      </p>
    );

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <p className="text-sm text-muted">{t('jobs.startedAt', { reading: hourMeterStart })}</p>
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
