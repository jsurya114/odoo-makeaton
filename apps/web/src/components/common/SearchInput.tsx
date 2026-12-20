// Shared search box. It reports the text on every key; the screen debounces it before calling the API.
import { Search } from 'lucide-react';

/** Props for a labelled search box. */
type SearchInputProps = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
};

export function SearchInput({ value, onChange, label, placeholder }: SearchInputProps) {
  return (
    <label className="grid min-w-0 flex-1 gap-2 text-sm font-semibold text-ink">
      {label}
      <span className="relative">
        <Search
          className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <input
          type="search"
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          className="min-h-12 w-full rounded-xl border border-line bg-surface pl-12 pr-4 text-base font-normal text-ink transition placeholder:text-muted/80 hover:border-brand-200 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100"
        />
      </span>
    </label>
  );
}
