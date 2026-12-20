// The operator adds photos of the finished field from the camera, one after another. A photo that did not go
// stays on the screen with the reason and a "Try again" button, so a weak signal does not lose it.
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera } from 'lucide-react';
import { MAX_JOB_PHOTOS } from '@dharti/shared';
import { ApiError } from '../../../lib/api-client';
import { useUploadPhoto } from '../jobs.api';

type Failed = { key: number; file: File; preview: string; message: string };

export function PhotoUploader({ cardId, photoCount }: { cardId: number; photoCount: number }) {
  const { t } = useTranslation();
  const upload = useUploadPhoto(cardId);
  const fileInput = useRef<HTMLInputElement>(null);
  const nextKey = useRef(0);
  const [failed, setFailed] = useState<Failed[]>([]);
  const full = photoCount >= MAX_JOB_PHOTOS;

  async function send(file: File, key: number) {
    try {
      await upload.mutateAsync(file);
      setFailed((list) => {
        list.filter((item) => item.key === key).forEach((item) => URL.revokeObjectURL(item.preview));
        return list.filter((item) => item.key !== key);
      });
    } catch (error: unknown) {
      const message = error instanceof ApiError ? error.message : t('jobs.photoNotSent');
      setFailed((list) => {
        const kept = list.find((item) => item.key === key);
        const entry = { key, file, preview: kept?.preview ?? URL.createObjectURL(file), message };
        return kept ? list.map((item) => (item.key === key ? entry : item)) : [...list, entry];
      });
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
          if (file) void send(file, nextKey.current++);
        }}
      />
      <button
        type="button"
        disabled={upload.isPending || full}
        className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl border border-brand-600 bg-surface px-5 text-lg font-semibold text-brand-700 transition hover:bg-brand-50 disabled:opacity-60"
        onClick={() => fileInput.current?.click()}
      >
        <Camera className="size-5" aria-hidden />
        {upload.isPending ? t('common.saving') : photoCount > 0 ? t('jobs.addPhoto') : t('jobs.takePhoto')}
      </button>
      <p className="text-sm text-muted">
        {full ? t('jobs.photoLimit', { max: MAX_JOB_PHOTOS }) : t('jobs.photoCount', { count: photoCount })}
      </p>
      {failed.length > 0 && (
        <ul className="grid gap-3">
          {failed.map((item) => (
            <li
              key={item.key}
              role="alert"
              className="flex items-center gap-3 rounded-card border border-red-100 bg-status-danger-bg p-3"
            >
              <img src={item.preview} alt="" className="size-16 rounded-xl object-cover" />
              <div className="grid min-w-0 flex-1 gap-2 text-sm">
                <p className="text-danger">{item.message}</p>
                <button
                  type="button"
                  disabled={upload.isPending}
                  className="min-h-11 w-fit rounded-xl border border-danger bg-surface px-4 font-medium disabled:opacity-60"
                  onClick={() => void send(item.file, item.key)}
                >
                  {t('common.retry')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
