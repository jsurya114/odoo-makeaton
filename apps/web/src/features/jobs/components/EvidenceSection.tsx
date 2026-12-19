// After the work, on the operator's phone: photos of the finished field, and a button to add more. The farmer's
// answer is taken by the office (the review screen), not here.
import { useTranslation } from 'react-i18next';
import type { JobCardItem } from '@dharti/shared';
import { PhotoGallery } from './PhotoGallery';
import { PhotoUploader } from './PhotoUploader';

export function EvidenceSection({ card }: { card: JobCardItem }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-4">
      <h2 className="text-lg font-bold">{t('jobs.evidence')}</h2>
      <PhotoGallery
        cardId={card.id}
        canRemove={card.farmerConfirmedAt === null && card.farmerDisputeNote === null}
      />
      <PhotoUploader cardId={card.id} photoCount={card.photoCount} />
    </div>
  );
}
