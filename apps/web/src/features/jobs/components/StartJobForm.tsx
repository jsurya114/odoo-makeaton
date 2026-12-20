// Starts a job: the operator reads the hour meter on the machine and taps Start.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { jobCardStartSchema, type OperatorJob } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { showServerErrors } from '../../../lib/form-errors';
import { ApiError } from '../../../lib/api-client';
import { useStartJob } from '../jobs.api';
import { draftStore, offlineSession, type StartDraft } from '../offline/offline.db';
import { isNetworkError } from '../offline/use-offline';

const meterOnly = jobCardStartSchema.pick({ hourMeterStart: true });
/** What the form holds while typing (the shared schema reads text or numbers) and what it gives once valid. */
type Values = { hourMeterStart: unknown };
type Valid = { hourMeterStart: string };

export function StartJobForm({ job }: { job: OperatorJob }) {
  const { t } = useTranslation();
  const start = useStartJob();
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // One id for this start. If the answer is lost and the start is sent again later, the server saves one card.
  const [clientUuid] = useState(() => crypto.randomUUID());
  const form = useForm<Values, unknown, Valid>({
    resolver: zodResolver(meterOnly),
    defaultValues: { hourMeterStart: '' },
  });

  async function submit(values: Valid) {
    setFormError(null);
    const session = offlineSession();
    // One payload per tap, used for the request and for the draft alike, so a start sent again after a lost answer
    // is the same one (the uuid also makes the server answer with the card it already made).
    const payload: StartDraft = {
      clientUuid,
      hourMeterStart: values.hourMeterStart,
      startedAt: new Date().toISOString(),
    };
    const saveOnPhone = async () => {
      try {
        const kept = await draftStore.save(session, job.bookingId, { start: payload });
        if (kept) setSaved(true);
        else setFormError(t('common.error'));
      } catch {
        setFormError(t('common.error'));
      }
    };
    if (!navigator.onLine) return saveOnPhone();
    try {
      await start.mutateAsync({ bookingId: job.bookingId, ...payload });
    } catch (error: unknown) {
      if (isNetworkError(error)) return saveOnPhone();
      if (!showServerErrors(form.setError, error, ['hourMeterStart']))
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
        className="inline-flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-brand-700 px-5 text-xl font-bold text-white shadow-button transition hover:bg-brand-800 active:translate-y-px disabled:opacity-60"
      >
        {!start.isPending && <Play className="size-6" aria-hidden />}
        {start.isPending ? t('common.saving') : t('jobs.start')}
      </button>
    </form>
  );
}
