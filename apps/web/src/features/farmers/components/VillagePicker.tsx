// Choose a village by typing part of its name in English or Hindi. Used by the farmer form, the field form and the filter.
import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { VillageItem } from '@dharti/shared';
import { localizedName } from '../../../lib/localized';
import { useDebouncedValue } from '../../../lib/use-debounced-value';
import { useVillages } from '../farmers.api';
import { PlaceSuggestions } from './PlaceSuggestions';

/**
 * Keyboard use without a mouse: ArrowDown from the box goes to the first result, Arrow keys move between results,
 * ArrowUp from the first result returns to the box, and Escape closes the list. Enter or Space picks the focused result.
 */
function moveWithArrows(event: KeyboardEvent<HTMLElement>, setOpen: (open: boolean) => void): void {
  const widget = event.currentTarget;
  const input = widget.querySelector('input');
  const options = Array.from(widget.querySelectorAll('button'));
  const at = options.indexOf(document.activeElement as HTMLButtonElement);
  if (event.key === 'Escape') {
    setOpen(false);
    input?.focus();
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    options[at + 1]?.focus();
  } else if (event.key === 'ArrowUp' && at >= 0) {
    event.preventDefault();
    (at === 0 ? input : options[at - 1])?.focus();
  }
}

/** Props for a controlled village picker. */
type VillagePickerProps = {
  label: string;
  value: Pick<VillageItem, 'id' | 'name' | 'nameHi'> | null;
  onChange: (village: VillageItem | null) => void;
  error?: string | undefined;
  /** Also offer villages from OpenStreetMap that are not saved yet (the farmer form). */
  searchMap?: boolean;
};

export function VillagePicker({ label, value, onChange, error, searchMap = false }: VillagePickerProps) {
  const { t, i18n } = useTranslation();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const typed = text.trim();
  // The API searches from two letters; with fewer it lists the first villages by name.
  const search = useDebouncedValue(typed.length >= 2 ? typed : '', 300);
  const villages = useVillages(search);
  const language = i18n.resolvedLanguage;

  if (value) {
    return (
      <div className="grid gap-2">
        <span className="text-sm font-medium">{label}</span>
        <div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4">
          <span>{localizedName(value.name, value.nameHi, language)}</span>
          <button
            type="button"
            className="min-h-11 text-sm font-medium text-brand-700"
            onClick={() => onChange(null)}
          >
            {t('villages.change')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <label className="text-sm font-medium" htmlFor="village-search">
        {label}
      </label>
      <div
        className="relative"
        // The list stays open while focus is anywhere inside this widget, so Tab can move from the box to a result.
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(event) => moveWithArrows(event, setOpen)}
      >
        <input
          id="village-search"
          type="search"
          value={text}
          placeholder={t('villages.search')}
          aria-invalid={Boolean(error)}
          onChange={(event) => setText(event.target.value)}
          onFocus={() => setOpen(true)}
          className="min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base text-ink transition hover:border-brand-200 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 placeholder:text-muted aria-[invalid=true]:border-danger"
        />
        {open && (
          <ul
            className="absolute inset-x-0 top-full z-10 mt-1 grid max-h-64 gap-1 overflow-auto rounded-xl border border-line bg-surface p-1 shadow-lg"
            aria-label={label}
          >
            {villages.isPending && <li className="text-sm text-muted">{t('common.loading')}</li>}
            {villages.isError && (
              <li role="alert" className="text-sm text-danger">
                {t('common.error')}
              </li>
            )}
            {villages.data?.items.length === 0 && (
              <li className="text-sm text-muted">{t('villages.none')}</li>
            )}
            {villages.data?.items.map((village) => (
              <li key={village.id}>
                <button
                  type="button"
                  className="min-h-11 w-full rounded-lg px-3 text-left text-sm hover:bg-brand-50"
                  onClick={() => onChange(village)}
                >
                  {localizedName(village.name, village.nameHi, language)}
                  <span className="text-muted"> · {village.districtName}</span>
                </button>
              </li>
            ))}
            {searchMap && search && <PlaceSuggestions search={search} onPick={onChange} />}
          </ul>
        )}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
