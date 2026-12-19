// The photos of a finished field, as small pictures that open full size. The operator sees them as they add
// them, and the office sees them before confirming for the farmer.
import { useTranslation } from 'react-i18next';
import { photoUrl, useJobPhotos } from '../jobs.api';

export function PhotoGallery({ cardId }: { cardId: number }) {
  const { t } = useTranslation();
  const photos = useJobPhotos(cardId);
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
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {photos.data.items.map((photo, index) => (
        <li key={photo.id}>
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
        </li>
      ))}
    </ul>
  );
}
