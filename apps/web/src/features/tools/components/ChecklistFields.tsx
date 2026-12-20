// The tool checklist staff go through when a tool goes out and when it comes back. Each item is fine, or has a
// note saying what is wrong. On return, what was seen at check-out is shown beside each item to compare.
import { useTranslation } from 'react-i18next';
import { TOOL_CHECK_ITEMS, type ToolCheckInput, type ToolInspectionItem } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';

/** Every item, fine: where a new checklist starts. */
export const freshChecklist = (): ToolCheckInput[] =>
  TOOL_CHECK_ITEMS.map((item) => ({ item, isOk: true, note: '' }));

type ChecklistFieldsProps = {
  value: ToolCheckInput[];
  onChange: (value: ToolCheckInput[]) => void;
  /** The message for one item's note, from the form's errors. */
  noteError: (index: number) => string | undefined;
  /** What staff saw when the tool went out, shown on return. */
  lent?: ToolInspectionItem[];
};

export function ChecklistFields({ value, onChange, noteError, lent }: ChecklistFieldsProps) {
  const { t } = useTranslation();
  const change = (index: number, patch: Partial<ToolCheckInput>) =>
    onChange(value.map((check, at) => (at === index ? { ...check, ...patch } : check)));

  return (
    <fieldset className="grid gap-3 rounded-2xl border border-line p-4">
      <legend className="px-1 text-sm font-semibold text-ink">{t('tools.checklist.title')}</legend>
      {value.map((check, index) => {
        const before = lent?.find((seen) => seen.stage === 'out' && seen.item === check.item);
        return (
          <div key={check.item} className="grid gap-2">
            <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
              <span>
                {t(`tools.checklist.items.${check.item}`)}
                {before && (
                  <span className="block text-xs font-normal text-muted">
                    {before.isOk
                      ? t('tools.checklist.fineWhenLent')
                      : t('tools.checklist.problemWhenLent', { note: before.note })}
                  </span>
                )}
              </span>
              <span className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5 accent-brand-600"
                  checked={check.isOk}
                  onChange={(event) => change(index, { isOk: event.target.checked, note: '' })}
                />
                {t(check.isOk ? 'tools.checklist.ok' : 'tools.checklist.problem')}
              </span>
            </label>
            {!check.isOk && (
              <FormField
                id={`check-${check.item}`}
                label={t('tools.checklist.note', { item: t(`tools.checklist.items.${check.item}`) })}
                placeholder={t('tools.checklist.notePlaceholder')}
                maxLength={200}
                autoComplete="off"
                error={noteError(index)}
                value={check.note ?? ''}
                onChange={(event) => change(index, { note: event.target.value })}
              />
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
