// The operator takes a photo of the finished field, sees it, and presses Save to send it. A photo that did not
// go stays on the screen with the reason, so a weak signal does not lose it: Save sends it again.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera } from 'lucide-react';
import { MAX_JOB_PHOTOS } from '@dharti/shared';
import { ApiError } from '../../../lib/api-client';
import { useUploadPhoto } from '../jobs.api';

type Chosen = { file: File; preview: string };

export function PhotoUploader({ cardId, photoCount }: { cardId: number; photoCount: number }) {
  const { t } = useTranslation();
  const upload = useUploadPhoto(cardId);
  const fileInput = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const full = photoCount >= MAX_JOB_PHOTOS;

  // Free the preview when it is replaced, discarded, saved or the screen closes.
  useEffect(() => () => (chosen ? URL.revokeObjectURL(chosen.preview) : undefined), [chosen]);

  async function save() {
    if (!chosen) return;
    setMessage(null);
    try {
      await upload.mutateAsync(chosen.file);
      setChosen(null);
    } catch (error: unknown) {
      setMessage(error instanceof ApiError ? error.message : t('jobs.photoNotSent'));
    }
  }

  return (
    <div className="grid gap-3">
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="sr-only"
        aria-label={t('jobs.takePhoto')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          setMessage(null);
          setChosen({ file, preview: URL.createObjectURL(file) });
        }}
      />
      {chosen ? (
        <div className="grid gap-3 rounded-card border border-line bg-surface p-3">
          <img src={chosen.preview} alt="" className="max-h-72 w-full rounded-xl object-cover" />
          {message && (
            <p role="alert" className="text-sm text-danger">
              {message}
            </p>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              disabled={upload.isPending}
              className="min-h-14 flex-1 rounded-xl bg-brand-600 px-5 text-lg font-semibold text-white shadow-button transition hover:bg-brand-700 disabled:opacity-60"
              onClick={() => void save()}
            >
              {upload.isPending ? t('common.saving') : t('jobs.savePhoto')}
            </button>
            <button
              type="button"
              disabled={upload.isPending}
              className="min-h-14 rounded-xl border border-line bg-surface px-4 font-medium transition hover:bg-brand-50 disabled:opacity-60"
              onClick={() => setChosen(null)}
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={full}
          className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl border border-brand-600 bg-surface px-5 text-lg font-semibold text-brand-700 transition hover:bg-brand-50 disabled:opacity-60"
          onClick={() => fileInput.current?.click()}
        >
          <Camera className="size-5" aria-hidden />
          {photoCount > 0 ? t('jobs.addPhoto') : t('jobs.takePhoto')}
        </button>
      )}
      <p className="text-sm text-muted">
        {full ? t('jobs.photoLimit', { max: MAX_JOB_PHOTOS }) : t('jobs.photoCount', { count: photoCount })}
      </p>
    </div>
  );
}
