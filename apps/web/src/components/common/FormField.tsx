// Shared labeled form control so field errors and help text stay consistent.
import type { InputHTMLAttributes, ReactNode, Ref } from 'react';

/** Props for a labeled input with inline hint and error states. */
type FormFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
  endAdornment?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
  /** React 19 passes ref as a prop, so a form library's register() can be spread straight onto the field. */
  ref?: Ref<HTMLInputElement>;
};

export function FormField({
  label,
  error,
  hint,
  id,
  endAdornment,
  inputRef,
  ref,
  ...inputProps
}: FormFieldProps) {
  const fieldId = id ?? inputProps.name ?? label.toLowerCase().replace(/\s+/g, '-');
  const messageId = `${fieldId}-message`;

  return (
    <div className="grid gap-2">
      <label className="text-sm font-medium" htmlFor={fieldId}>
        {label}
      </label>
      <div className="relative">
        <input
          {...inputProps}
          ref={inputRef ?? ref}
          id={fieldId}
          aria-invalid={Boolean(error)}
          aria-describedby={error || hint ? messageId : undefined}
          className="min-h-12 w-full rounded-lg border border-line bg-surface px-4 text-base text-ink placeholder:text-muted aria-[invalid=true]:border-danger"
        />
        {endAdornment}
      </div>
      {(error || hint) && (
        <p id={messageId} className={`text-sm ${error ? 'text-danger' : 'text-muted'}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
