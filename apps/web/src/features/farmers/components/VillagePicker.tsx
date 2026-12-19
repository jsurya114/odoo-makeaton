// Choose a village by typing part of its name in English or Hindi. Used by the farmer form, the field form and the filter.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VillageItem } from '@dharti/shared';
import { localizedName } from '../../../lib/localized';
import { useDebouncedValue } from '../../../lib/use-debounced-value';
import { useVillages } from '../farmers.api';

/** Props for a controlled village picker. */
type VillagePickerProps = {
  label: string;
  value: Pick<VillageItem, 'id' | 'name' | 'nameHi'> | null;
  onChange: (village: VillageItem | null) => void;
  error?: string | undefined;
};

export function VillagePicker({ label, value, onChange, error }: VillagePickerProps) {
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
        <div className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4">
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
      <div className="relative">
        <input
          id="village-search"
          type="search"
          value={text}
          placeholder={t('villages.search')}
          aria-invalid={Boolean(error)}
          onChange={(event) => setText(event.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          className="min-h-12 w-full rounded-lg border border-line bg-surface px-4 text-base text-ink placeholder:text-muted aria-[invalid=true]:border-danger"
        />
        {open && (
          <ul
            className="absolute inset-x-0 top-full z-10 mt-1 grid max-h-64 gap-1 overflow-auto rounded-lg border border-line bg-surface p-1 shadow-lg"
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
                  // mousedown keeps the input focused until the choice is made, so the list does not vanish first.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onChange(village)}
                >
                  {localizedName(village.name, village.nameHi, language)}
                  <span className="text-muted"> · {village.districtName}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
