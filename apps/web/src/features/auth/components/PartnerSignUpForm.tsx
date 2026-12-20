// A machine owner signs up as a partner on the sign-in page and is signed in at once. Their equipment is only
// bookable after the owner or staff approve it, so signing up gives no access to anyone else's data.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Phone, UserRound } from 'lucide-react';
import {
  MIN_PARTNER_PASSWORD_LENGTH,
  partnerSignupFormSchema,
  type PartnerSignupFormInput,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { SecretPair } from '../../../components/common/SecretPair';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useSignUp } from '../auth.api';

type Values = { fullName: string; phone: string; password: string; confirm: string; upiId?: unknown };
const FIELDS = ['fullName', 'phone', 'password', 'upiId'] as const;

export function PartnerSignUpForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const signUp = useSignUp();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values, unknown, PartnerSignupFormInput>({
    resolver: zodResolver(partnerSignupFormSchema),
    defaultValues: { fullName: '', phone: '', password: '', confirm: '', upiId: '' },
  });
  const { errors } = form.formState;

  async function submit({ confirm: _confirm, ...values }: PartnerSignupFormInput) {
    setFormError(null);
    try {
      await signUp.mutateAsync(values);
      navigate('/', { replace: true });
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('auth.signUpError'));
    }
  }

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
      <SecretPair
        label={t('auth.newPassword')}
        confirmLabel={t('auth.confirmPassword')}
        hint={t('auth.newPasswordHint', { count: MIN_PARTNER_PASSWORD_LENGTH })}
        first={form.register('password')}
        second={form.register('confirm')}
        error={errors.password?.message}
        confirmError={errors.confirm?.message}
      />
      <FormField
        label={t('auth.upiId')}
        hint={t('auth.upiIdHint')}
        autoComplete="off"
        error={errors.upiId?.message}
        {...form.register('upiId')}
      />
      {formError && (
        <p
          role="alert"
          className="rounded-xl border border-red-100 bg-status-danger-bg p-3 text-sm text-danger"
        >
          {formError}
        </p>
      )}
      <button type="submit" disabled={signUp.isPending} className={`${ui.primary} mt-1 min-h-12 text-base`}>
        {t(signUp.isPending ? 'auth.signingUp' : 'auth.signUp')}
      </button>
    </form>
  );
}
