// The farmer's answer on a finished job: confirm it, or say what they disagree with. The same buttons and rules
// serve the operator's phone (the farmer is beside them) and the office screen (the farmer is on the phone).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { jobCardDisputeSchema, type JobCardDisputeInput, type JobCardItem } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { useConfirmJob, useDisputeJob } from '../jobs.api';

export function ConfirmPanel({ card, hint }: { card: JobCardItem; hint: string }) {
  const { t } = useTranslation();
  const confirm = useConfirmJob(card.id);
  const dispute = useDisputeJob(card.id);
  const [disagreeing, setDisagreeing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<JobCardDisputeInput>({
    resolver: zodResolver(jobCardDisputeSchema),
    defaultValues: { note: '' },
  });

  const fail = (error: unknown) => setMessage(error instanceof ApiError ? error.message : t('common.error'));

  async function sendDispute(values: JobCardDisputeInput) {
    setMessage(null);
    try {
      await dispute.mutateAsync(values);
      setDisagreeing(false);
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, ['note'])) fail(error);
    }
  }

  return (
    <div className="grid gap-4">
      {card.farmerDisputeNote && (
        <p className="rounded-xl bg-status-warning-bg p-3 text-sm text-warning">
          {t('jobs.disputed', { note: card.farmerDisputeNote })}
        </p>
      )}
      <p className="text-sm text-muted">{hint}</p>
      <button
        type="button"
        disabled={confirm.isPending || !card.hasPhoto}
        className="min-h-14 rounded-xl bg-brand-600 shadow-button transition hover:bg-brand-700 px-5 text-lg font-semibold text-white disabled:opacity-60"
        onClick={() => {
          setMessage(null);
          confirm.mutate(undefined, { onError: fail });
        }}
      >
        {confirm.isPending ? t('common.saving') : t('jobs.farmerConfirms')}
      </button>
      {!card.hasPhoto && <p className="text-sm text-muted">{t('jobs.photoFirst')}</p>}
      {disagreeing ? (
        <form className="grid gap-3" noValidate onSubmit={form.handleSubmit(sendDispute)}>
          <FormField
            label={t('jobs.disputeNote')}
            autoComplete="off"
            error={form.formState.errors.note?.message}
            {...form.register('note')}
          />
          <div className="flex gap-3">
            <button
              type="submit"
              disabled={dispute.isPending}
              className="min-h-12 flex-1 rounded-xl bg-danger px-4 font-semibold text-white disabled:opacity-60"
            >
              {dispute.isPending ? t('common.saving') : t('jobs.saveDispute')}
            </button>
            <button
              type="button"
              className="min-h-12 rounded-xl border border-line bg-surface transition hover:bg-brand-50 px-4 font-medium"
              onClick={() => setDisagreeing(false)}
            >
              {t('common.cancel')}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="min-h-12 rounded-xl border border-danger bg-surface px-5 font-semibold text-danger"
          onClick={() => setDisagreeing(true)}
        >
          {t('jobs.farmerDisagrees')}
        </button>
      )}
      {message && (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      )}
    </div>
  );
}
