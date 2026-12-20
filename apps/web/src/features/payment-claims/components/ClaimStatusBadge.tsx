// Whether a reported payment is being checked, accepted or rejected.
import { useTranslation } from 'react-i18next';
import type { PaymentClaimStatus } from '@dharti/shared';
import { StatusBadge, type StatusTone } from '../../../components/common/StatusBadge';

const TONES: Record<PaymentClaimStatus, StatusTone> = {
  pending: 'warning',
  accepted: 'success',
  rejected: 'danger',
};

export function ClaimStatusBadge({ status }: { status: PaymentClaimStatus }) {
  const { t } = useTranslation();
  return <StatusBadge label={t(`pay.statuses.${status}`)} tone={TONES[status]} dot />;
}
