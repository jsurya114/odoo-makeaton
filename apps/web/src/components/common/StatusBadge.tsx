// Shared status label that pairs its color with readable text.
/** Semantic color intent for status labels. */
export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral' | 'accent';

/** Props for a status label that always includes readable text. */
type StatusBadgeProps = { label: string; tone?: StatusTone; dot?: boolean };

const TONE_CLASSES: Record<StatusTone, string> = {
  success: 'bg-status-success-bg text-brand-700 ring-brand-100',
  warning: 'bg-status-warning-bg text-warning ring-gold-100',
  danger: 'bg-status-danger-bg text-danger ring-red-100',
  neutral: 'bg-status-neutral-bg text-status-neutral-text ring-slate-200',
  accent: 'bg-gold-50 text-gold-700 ring-gold-100',
};
const DOT_CLASSES: Record<StatusTone, string> = {
  success: 'bg-brand-600',
  warning: 'bg-gold',
  danger: 'bg-danger',
  neutral: 'bg-slate-400',
  accent: 'bg-gold',
};

export function StatusBadge({ label, tone = 'neutral', dot = false }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${TONE_CLASSES[tone]}`}
    >
      {dot && <span aria-hidden="true" className={`size-1.5 rounded-full ${DOT_CLASSES[tone]}`} />}
      {label}
    </span>
  );
}
