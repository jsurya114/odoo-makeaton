// A staff member or an operator asks for an account. Nothing is created until the owner approves, so after sending
// the form says so instead of signing anyone in. The answer is the same whether or not the phone is already known.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { CheckCircle2, Lock, Phone, UserRound } from 'lucide-react';
import { MIN_PARTNER_PASSWORD_LENGTH, signupRequestSchema, type SignupRequestInput } from '@dharti/shared';
import type { SignupRole } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useRequestAccess } from '../auth.api';

type Values = { fullName: string; phone: string; password: string; role: SignupRole };
const FIELDS = ['fullName', 'phone', 'password'] as const;

export function RequestAccessForm({ role, onDone }: { role: SignupRole; onDone: () => void }) {
  const { t } = useTranslation();
  const request = useRequestAccess();
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values, unknown, SignupRequestInput>({
    resolver: zodResolver(signupRequestSchema),
    defaultValues: { fullName: '', phone: '', password: '', role },
  });
  const { errors } = form.formState;

  async function submit(values: SignupRequestInput) {
    setFormError(null);
    try {
      // The role is the chosen tab, whatever the form held when the tab changed.
      await request.mutateAsync({ ...values, role });
      setSent(true);
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('auth.signUpError'));
    }
  }

  if (sent)
    return (
      <div role="status" className="grid gap-4 rounded-card border border-line bg-canvas p-5">
        <CheckCircle2 className="size-8 text-brand-600" aria-hidden />
        <h2 className="text-lg font-semibold text-ink">{t('auth.requestSent')}</h2>
        <p className="text-sm text-muted">{t('auth.requestSentText')}</p>
        <button type="button" className={ui.secondary} onClick={onDone}>
          {t('auth.backToSignIn')}
        </button>
      </div>
    );

  return (
    <form className="grid gap-5" noValidate onSubmit={form.handleSubmit(submit)}>
      <FormField
        label={t('auth.fullName')}
        autoComplete="name"
        required
        startIcon={<UserRound className="size-5" aria-hidden />}
        error={errors.fullName?.message}
        {...form.register('fullName')}
      />
      <FormField
        label={t('auth.phone')}
        type="tel"
        inputMode="numeric"
        autoComplete="username"
        required
        maxLength={10}
        startIcon={<Phone className="size-5" aria-hidden />}
        error={errors.phone?.message}
        {...form.register('phone')}
      />
      <FormField
        label={t('auth.newPassword')}
        hint={t('auth.newPasswordHint', { count: MIN_PARTNER_PASSWORD_LENGTH })}
        type="password"
        autoComplete="new-password"
        required
        startIcon={<Lock className="size-5" aria-hidden />}
        error={errors.password?.message}
        {...form.register('password')}
      />
      {formError && (
        <p
          role="alert"
          className="rounded-xl border border-red-100 bg-status-danger-bg p-3 text-sm text-danger"
        >
          {formError}
        </p>
      )}
      <button type="submit" disabled={request.isPending} className={`${ui.primary} mt-1 min-h-12 text-base`}>
        {t(request.isPending ? 'auth.signingUp' : 'auth.requestAccess')}
      </button>
    </form>
  );
}
