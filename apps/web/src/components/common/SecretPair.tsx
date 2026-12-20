// A new password or PIN is typed twice, both hidden, so a typing slip is caught before it locks someone out. The
// secret is never shown on screen: whoever sets it tells the person afterwards, and the server stores only its hash.
import type { UseFormRegisterReturn } from 'react-hook-form';
import { Lock } from 'lucide-react';
import { FormField } from './FormField';

type Props = {
  label: string;
  confirmLabel: string;
  hint?: string;
  first: UseFormRegisterReturn;
  second: UseFormRegisterReturn;
  error?: string | undefined;
  confirmError?: string | undefined;
};

export function SecretPair({ label, confirmLabel, hint, first, second, error, confirmError }: Props) {
  return (
    <>
      <FormField
        label={label}
        {...(hint ? { hint } : {})}
        type="password"
        autoComplete="new-password"
        required
        startIcon={<Lock className="size-5" aria-hidden />}
        error={error}
        {...first}
      />
      <FormField
        label={confirmLabel}
        type="password"
        autoComplete="new-password"
        required
        startIcon={<Lock className="size-5" aria-hidden />}
        error={confirmError}
        {...second}
      />
    </>
  );
}
