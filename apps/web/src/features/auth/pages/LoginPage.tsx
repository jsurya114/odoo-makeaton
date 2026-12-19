// Authentication entry screen posts credentials to the API and never stores tokens in the browser.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { authLoginSchema, type AuthLoginInput } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { useLogin } from '../auth.api';

type LoginMethod = 'staff' | 'operator';

export function LoginPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const login = useLogin();
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('staff');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);
  const form = useForm<AuthLoginInput>({
    resolver: zodResolver(authLoginSchema),
    defaultValues: { phone: '', password: '' },
  });
  const phoneField = form.register('phone');
  const { ref: phoneRef, ...phoneInput } = phoneField;
  const credentialField = loginMethod === 'operator' ? form.register('pin') : form.register('password');
  const { ref: credentialRef, ...credentialInput } = credentialField;
  const hasCredentialError =
    loginMethod === 'operator'
      ? 'pin' in form.formState.errors && Boolean(form.formState.errors.pin)
      : 'password' in form.formState.errors && Boolean(form.formState.errors.password);

  useEffect(() => {
    document.title = `${t('auth.title')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  async function handleSubmit(credentials: AuthLoginInput) {
    setError(null);
    setSubmitting(true);
    try {
      await login.mutateAsync(credentials);
      navigate('/', { replace: true });
    } catch {
      setError(t('auth.signInError'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-canvas px-4 py-8">
      <section className="login-card min-w-0 rounded-card border border-line bg-surface p-6 shadow-sm sm:p-8">
        <div className="mb-8">
          <span
            aria-hidden="true"
            className="mb-4 grid size-12 place-items-center rounded-xl bg-brand-600 text-xl font-semibold text-white"
          >
            ध
          </span>
          <h1 className="text-2xl font-semibold">{t('auth.title')}</h1>
          <p className="mt-2 text-sm text-muted">{t('auth.subtitle')}</p>
        </div>
        <form className="grid gap-5" noValidate onSubmit={form.handleSubmit(handleSubmit)}>
          <div className="grid gap-2">
            <label className="text-sm font-medium" htmlFor="role">
              {t('auth.role')}
            </label>
            <select
              id="role"
              value={loginMethod}
              onChange={(event) => {
                const nextMethod = event.target.value as LoginMethod;
                const phone = form.getValues('phone');
                setLoginMethod(nextMethod);
                form.reset(nextMethod === 'operator' ? { phone, pin: '' } : { phone, password: '' });
              }}
              className="min-h-12 rounded-lg border border-line bg-surface px-4 text-base"
            >
              {(['staff', 'operator'] as const).map((item) => (
                <option key={item} value={item}>
                  {t(`auth.loginMethods.${item}`)}
                </option>
              ))}
            </select>
          </div>
          <FormField
            {...phoneInput}
            inputRef={phoneRef}
            type="tel"
            inputMode="numeric"
            autoComplete="username"
            required
            maxLength={10}
            label={t('auth.phone')}
            error={form.formState.errors.phone && t('auth.phoneError')}
          />
          <FormField
            {...credentialInput}
            inputRef={credentialRef}
            type="password"
            autoComplete="current-password"
            required
            label={t(loginMethod === 'operator' ? 'auth.pin' : 'auth.password')}
            error={
              hasCredentialError
                ? t(loginMethod === 'operator' ? 'auth.pinError' : 'auth.passwordError')
                : undefined
            }
          />
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-danger">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="min-h-12 rounded-lg bg-brand-600 px-4 font-semibold text-white hover:bg-brand-700 disabled:cursor-wait disabled:opacity-60"
          >
            {t(isSubmitting ? 'auth.signingIn' : 'auth.signIn')}
          </button>
        </form>
      </section>
    </main>
  );
}
