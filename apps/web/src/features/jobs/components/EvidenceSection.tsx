// After the work, on the operator's phone: photos of the finished field and a button to add more. Once there is a
// photo, Save closes the job and goes back to the day. The farmer's answer is taken by the office (the review
// screen), not here.
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { JobCardItem } from '@dharti/shared';
import { useToast } from '../../../components/common/Toast';
import { PhotoGallery } from './PhotoGallery';
import { PhotoUploader } from './PhotoUploader';

export function EvidenceSection({ card, doneTo }: { card: JobCardItem; doneTo: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  return (
    <div className="grid gap-4">
      <h2 className="text-lg font-bold">{t('jobs.evidence')}</h2>
      <PhotoGallery
        cardId={card.id}
        canRemove={card.farmerConfirmedAt === null && card.farmerDisputeNote === null}
      />
      <PhotoUploader cardId={card.id} photoCount={card.photoCount} />
      {card.photoCount > 0 && (
        <button
          type="button"
          className="min-h-14 rounded-xl bg-brand-600 px-5 text-lg font-semibold text-white shadow-button transition hover:bg-brand-700"
          onClick={() => {
            toast.show('success', t('jobs.photosSaved'));
            navigate(doneTo);
          }}
        >
          {t('jobs.savePhotos')}
        </button>
      )}
    </div>
  );
}
