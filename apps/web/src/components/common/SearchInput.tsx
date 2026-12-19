// Shared search box. It reports the text on every key; the screen debounces it before calling the API.

/** Props for a labelled search box. */
type SearchInputProps = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
};

export function SearchInput({ value, onChange, label, placeholder }: SearchInputProps) {
  return (
    <label className="grid min-w-0 flex-1 gap-2 text-sm font-medium">
      {label}
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-12 w-full rounded-lg border border-line bg-surface px-4 text-base font-normal text-ink placeholder:text-muted"
      />
    </label>
  );
}
