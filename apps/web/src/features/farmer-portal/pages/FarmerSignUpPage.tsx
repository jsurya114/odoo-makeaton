// A new farmer makes their own account and is signed in at once. A farmer whose number the office already has is
// told to ask for a PIN, because a phone number alone does not prove who is typing it.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Lock, Phone, UserRound } from 'lucide-react';
import {
  LANGUAGE_CODES,
  MIN_FARMER_PIN_LENGTH,
  farmerSignupSchema,
  type FarmerSignupInput,
  type LanguageCode,
  type VillageItem,
} from '@dharti/shared';
import { Logo } from '../../../components/brand/Logo';
import { FormField } from '../../../components/common/FormField';
import { LanguageToggle } from '../../../components/common/LanguageToggle';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useFarmerSignUp } from '../../auth/auth.api';
import { VillagePicker } from '../../farmers/components/VillagePicker';

type SignUpValues = {
  fullName: string;
  phone: string;
  villageId: unknown;
  preferredLanguage?: LanguageCode | undefined;
  pin: string;
};
const FIELDS = ['fullName', 'phone', 'villageId', 'pin'] as const;

export function FarmerSignUpPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const signUp = useFarmerSignUp();
  const [village, setVillage] = useState<VillageItem | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<SignUpValues, unknown, FarmerSignupInput>({
    resolver: zodResolver(farmerSignupSchema),
    defaultValues: {
      fullName: '',
      phone: '',
      villageId: '',
      pin: '',
      preferredLanguage: i18n.resolvedLanguage === 'en' ? 'en' : 'hi',
    },
  });
  const { errors } = form.formState;

  useEffect(() => {
    document.title = `${t('portal.signUp')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  async function submit(values: FarmerSignupInput) {
    setFormError(null);
    try {
      await signUp.mutateAsync(values);
      navigate('/my', { replace: true });
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  function chooseVillage(next: VillageItem | null) {
    setVillage(next);
    form.setValue('villageId', next ? next.id : '', { shouldValidate: form.formState.isSubmitted });
  }

  return (
    <main className="min-h-screen bg-canvas px-4 py-8 sm:py-12">
      <div className={`${ui.card} mx-auto grid max-w-lg animate-rise gap-6 p-6 sm:p-8`}>
        <div className="flex items-center justify-between gap-3">
          <Logo compact />
          <LanguageToggle />
        </div>
        <div className="grid gap-1">
          <h1 className="text-2xl font-bold">{t('portal.signUp')}</h1>
          <p className="text-sm text-muted">{t('portal.signUpHint')}</p>
        </div>
        <form className="grid gap-5" noValidate onSubmit={form.handleSubmit(submit)}>
          <FormField
            label={t('farmers.fullName')}
            autoComplete="name"
            startIcon={<UserRound className="size-5" aria-hidden />}
            error={errors.fullName?.message}
            {...form.register('fullName')}
          />
          <FormField
            label={t('farmers.phone')}
            type="tel"
            inputMode="numeric"
            maxLength={10}
            autoComplete="username"
            startIcon={<Phone className="size-5" aria-hidden />}
            error={errors.phone?.message}
            {...form.register('phone')}
          />
          <VillagePicker
            label={t('farmers.village')}
            value={village}
            onChange={chooseVillage}
            error={errors.villageId?.message}
          />
          <SelectField
            label={t('farmers.language')}
            options={LANGUAGE_CODES.map((value) => ({
              value,
              label: t(value === 'hi' ? 'common.hindi' : 'common.english'),
            }))}
            {...form.register('preferredLanguage')}
          />
          <FormField
            label={t('portal.pin')}
            type="password"
            autoComplete="new-password"
            hint={t('portal.pinHint', { count: MIN_FARMER_PIN_LENGTH })}
            startIcon={<Lock className="size-5" aria-hidden />}
            error={errors.pin?.message}
            {...form.register('pin')}
          />
          {formError && (
            <p role="alert" className="text-sm text-danger">
              {formError}
            </p>
          )}
          <button type="submit" disabled={signUp.isPending} className={`${ui.primary} min-h-12 text-base`}>
            {t(signUp.isPending ? 'common.saving' : 'portal.createAccount')}
          </button>
        </form>
        <p className="text-center text-sm text-muted">
          {t('portal.haveAccount')}{' '}
          <Link to="/login" className="font-semibold text-brand-700">
            {t('auth.signIn')}
          </Link>
        </p>
      </div>
    </main>
  );
}
