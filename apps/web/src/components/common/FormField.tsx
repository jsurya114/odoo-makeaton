// Shared labeled form control so field errors and help text stay consistent. A password field gets an eye button
// that shows or hides what was typed, so a slip can be seen and fixed on a small phone keyboard.
import { useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';

/** Props for a labeled input with inline hint and error states. */
type FormFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
  endAdornment?: ReactNode;
  /** An icon drawn inside the box on the left, such as a phone for a phone number. */
  startIcon?: ReactNode;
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
  startIcon,
  inputRef,
  ref,
  ...inputProps
}: FormFieldProps) {
  const fieldId = id ?? inputProps.name ?? label.toLowerCase().replace(/\s+/g, '-');
  const messageId = `${fieldId}-message`;
  const { t } = useTranslation();
  const [revealed, setRevealed] = useState(false);
  const isPassword = inputProps.type === 'password';

  return (
    <div className="grid gap-2">
      <label className="text-sm font-semibold text-ink" htmlFor={fieldId}>
        {label}
      </label>
      <div className="relative">
        {startIcon && (
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted">
            {startIcon}
          </span>
        )}
        <input
          {...inputProps}
          type={isPassword && revealed ? 'text' : inputProps.type}
          ref={inputRef ?? ref}
          id={fieldId}
          aria-invalid={Boolean(error)}
          aria-describedby={error || hint ? messageId : undefined}
          className={`min-h-12 w-full rounded-xl border border-line bg-surface ${startIcon ? 'pl-12' : 'pl-4'} ${isPassword ? 'pr-12' : 'pr-4'} text-base text-ink shadow-[inset_0_1px_2px_rgb(29_42_33/0.04)] transition placeholder:text-muted/80 hover:border-brand-200 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-red-100`}
        />
        {isPassword && (
          <button
            type="button"
            aria-pressed={revealed}
            aria-label={t(revealed ? 'common.hidePassword' : 'common.showPassword')}
            className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-muted transition hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100"
            onClick={() => setRevealed((value) => !value)}
          >
            {revealed ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
          </button>
        )}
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
