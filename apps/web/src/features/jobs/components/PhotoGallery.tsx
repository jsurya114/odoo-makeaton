// The photos of a finished field, as small pictures that open full size. The operator sees them as they add
// them, and the office sees them before confirming for the farmer.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { photoUrl, useJobPhotos, useRemovePhoto } from '../jobs.api';

/** `canRemove` shows a remove button on each photo: the operator, until the farmer has confirmed. */
export function PhotoGallery({ cardId, canRemove = false }: { cardId: number; canRemove?: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const photos = useJobPhotos(cardId);
  const remove = useRemovePhoto(cardId);
  // The photo waiting for "yes, remove it", by its position so the question can say which one.
  const [asking, setAsking] = useState<{ id: number; number: number } | null>(null);

  async function confirmRemove() {
    if (!asking) return;
    const { number, id } = asking;
    setAsking(null);
    try {
      await remove.mutateAsync(id);
      toast.show('success', t('jobs.photoRemoved', { number }));
    } catch (error: unknown) {
      toast.show('error', error instanceof ApiError ? error.message : t('jobs.photoNotRemoved'));
    }
  }
  if (photos.isPending)
    return (
      <p role="status" className="text-sm text-muted">
        {t('common.loading')}
      </p>
    );
  if (photos.isError)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
        <p>{t('jobs.photosError')}</p>
        <button
          type="button"
          className="min-h-11 rounded-xl border border-line bg-surface px-4 font-medium text-ink transition hover:bg-brand-50"
          onClick={() => void photos.refetch()}
        >
          {t('common.retry')}
        </button>
      </div>
    );
  if (photos.data.items.length === 0) return <p className="text-sm text-muted">{t('jobs.noPhotos')}</p>;
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.data.items.map((photo, index) => (
          <li key={photo.id} className="relative">
            <a
              href={photoUrl(cardId, photo.id)}
              target="_blank"
              rel="noreferrer"
              aria-label={t('jobs.openPhoto', { number: index + 1 })}
            >
              <img
                src={photoUrl(cardId, photo.id)}
                alt={t('jobs.photoAlt', { number: index + 1 })}
                loading="lazy"
                className="aspect-square w-full rounded-card border border-line object-cover"
              />
            </a>
            {canRemove && (
              <button
                type="button"
                disabled={remove.isPending}
                aria-label={t('jobs.removePhoto', { number: index + 1 })}
                onClick={() => setAsking({ id: photo.id, number: index + 1 })}
                className="absolute right-2 top-2 grid size-11 place-items-center rounded-full bg-surface/95 text-danger shadow-card transition hover:bg-red-50 disabled:opacity-60"
              >
                <Trash2 className="size-5" aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={asking !== null}
        title={t('jobs.removeTitle', { number: asking?.number })}
        description={t('jobs.removeDescription')}
        confirmLabel={t('jobs.removeConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void confirmRemove()}
        onCancel={() => setAsking(null)}
      />
    </>
  );
}
