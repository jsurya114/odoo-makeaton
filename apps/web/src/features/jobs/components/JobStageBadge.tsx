// The stage of a job as a labelled badge: not started, working, waiting for the farmer, or confirmed.
import { useTranslation } from 'react-i18next';
import type { JobStage } from '@dharti/shared';
import { StatusBadge, type StatusTone } from '../../../components/common/StatusBadge';

const TONES: Record<JobStage, StatusTone> = {
  not_started: 'neutral',
  working: 'accent',
  finished: 'warning',
  confirmed: 'success',
};

export function JobStageBadge({ stage }: { stage: JobStage }) {
  const { t } = useTranslation();
  return <StatusBadge label={t(`jobs.stages.${stage}`)} tone={TONES[stage]} dot />;
}
