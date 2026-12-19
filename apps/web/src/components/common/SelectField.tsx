// Shared labeled select, styled like FormField so forms and filters look the same.
import type { SelectHTMLAttributes } from 'react';

/** One choice in a select; the label is already translated. */
export type SelectOption = { value: string; label: string };

/** Props for a labeled select with an inline error. */
type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  options: SelectOption[];
  error?: string;
};

export function SelectField({ label, options, error, id, ...selectProps }: SelectFieldProps) {
  const fieldId = id ?? selectProps.name ?? label.toLowerCase().replace(/\s+/g, '-');
  const messageId = `${fieldId}-message`;

  return (
    <div className="grid gap-2">
      <label className="text-sm font-semibold text-ink" htmlFor={fieldId}>
        {label}
      </label>
      <select
        {...selectProps}
        id={fieldId}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? messageId : undefined}
        className="min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base text-ink transition hover:border-brand-200 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 aria-[invalid=true]:border-danger"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && (
        <p id={messageId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
