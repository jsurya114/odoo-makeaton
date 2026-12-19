// Shared status label that pairs its color with readable text.
/** Semantic color intent for status labels. */
export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral';

/** Props for a status label that always includes readable text. */
type StatusBadgeProps = { label: string; tone?: StatusTone };

const TONE_CLASSES: Record<StatusTone, string> = {
  success: 'bg-status-success-bg text-brand-700',
  warning: 'bg-status-warning-bg text-warning',
  danger: 'bg-status-danger-bg text-danger',
  neutral: 'bg-status-neutral-bg text-status-neutral-text',
};

export function StatusBadge({ label, tone = 'neutral' }: StatusBadgeProps) {
  return (
    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${TONE_CLASSES[tone]}`}>
      {label}
    </span>
  );
}
