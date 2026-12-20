// Reminds a farmer about dues or a late tool, and says whether a message was made or today's was already there.
import { useTranslation } from 'react-i18next';
import { BellRing } from 'lucide-react';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { useSendReminder, type ReminderTarget } from '../billing.api';

type RemindButtonProps = {
  target: ReminderTarget;
  label: string;
  /** Names the farmer for a screen reader when the button repeats on every row. */
  description?: string;
};

export function RemindButton({ target, label, description }: RemindButtonProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const remind = useSendReminder();

  async function send() {
    try {
      const { created } = await remind.mutateAsync(target);
      toast.show('success', t(created ? 'khata.reminded' : 'khata.remindedAlready'));
    } catch (error: unknown) {
      toast.show('error', error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <button
      type="button"
      className={ui.secondary}
      aria-label={description}
      disabled={remind.isPending}
      onClick={() => void send()}
    >
      <BellRing className="size-4" aria-hidden />
      {label}
    </button>
  );
}
