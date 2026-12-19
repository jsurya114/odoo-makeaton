// After the work: a photo of the finished field, then the farmer confirms on this phone or says what they disagree with.
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { jobCardDisputeSchema, type JobCardDisputeInput, type JobCardItem } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { useConfirmJob, useDisputeJob, useUploadPhoto } from '../jobs.api';

export function EvidenceSection({ card }: { card: JobCardItem }) {
  const { t } = useTranslation();
  const upload = useUploadPhoto(card.id);
  const confirm = useConfirmJob(card.id);
  const dispute = useDisputeJob(card.id);
  const fileInput = useRef<HTMLInputElement>(null);
  const [photoVersion, setPhotoVersion] = useState(0);
  const [disagreeing, setDisagreeing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<JobCardDisputeInput>({
    resolver: zodResolver(jobCardDisputeSchema),
    defaultValues: { note: '' },
  });

  const fail = (error: unknown) => setMessage(error instanceof ApiError ? error.message : t('common.error'));

  async function sendPhoto(file: File | undefined) {
    if (!file) return;
    setMessage(null);
    try {
      await upload.mutateAsync(file);
      setPhotoVersion((version) => version + 1);
    } catch (error: unknown) {
      fail(error);
    }
  }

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
      <h2 className="text-lg font-bold">{t('jobs.evidence')}</h2>
      {card.hasPhoto && (
        <img
          // The photo is replaced in place, so the address changes after each upload to show the new one.
          src={`/api/job-cards/${card.id}/photo?v=${photoVersion}`}
          alt={t('jobs.photoAlt')}
          className="max-h-72 w-full rounded-card border border-line object-cover"
        />
      )}
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="sr-only"
        aria-label={t('jobs.takePhoto')}
        onChange={(event) => {
          void sendPhoto(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <button
        type="button"
        disabled={upload.isPending}
        className="min-h-14 rounded-xl border border-brand-600 bg-surface transition hover:bg-brand-50 px-5 text-lg font-semibold text-brand-700 disabled:opacity-60"
        onClick={() => fileInput.current?.click()}
      >
        {upload.isPending ? t('common.saving') : card.hasPhoto ? t('jobs.retakePhoto') : t('jobs.takePhoto')}
      </button>
      {card.farmerDisputeNote && (
        <p className="rounded-xl bg-status-warning-bg p-3 text-sm text-warning">
          {t('jobs.disputed', { note: card.farmerDisputeNote })}
        </p>
      )}
      <p className="text-sm text-muted">{t('jobs.handOver')}</p>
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
