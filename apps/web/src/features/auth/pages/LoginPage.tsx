// Authentication entry screen posts credentials to the API and never stores tokens in the browser.
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { FormField } from '../../../components/common/FormField';
import { useLogin, type UserRole } from '../auth.api';

export function LoginPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const login = useLogin();
  const [role, setRole] = useState<UserRole>('office');
  const [error, setError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const [secretError, setSecretError] = useState<string | undefined>();
  const [isSubmitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = `${t('auth.title')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formData = new FormData(event.currentTarget);
    const phone = String(formData.get('phone') ?? '').trim();
    const secret = String(formData.get('secret') ?? '');

    const hasValidPhone = /^[6-9]\d{9}$/.test(phone);
    const hasValidSecret = role === 'operator' ? /^\d{4,6}$/.test(secret) : secret.length >= 8;
    setPhoneError(hasValidPhone ? undefined : t('auth.phoneError'));
    setSecretError(
      hasValidSecret ? undefined : t(role === 'operator' ? 'auth.pinError' : 'auth.passwordError'),
    );
    if (!hasValidPhone || !hasValidSecret) return;

    setSubmitting(true);
    try {
      await login.mutateAsync(role === 'operator' ? { phone, pin: secret } : { phone, password: secret });
      navigate('/', { replace: true });
    } catch {
      setError(t('auth.signInError'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-4 py-8">
      <section className="w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-sm sm:p-8">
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
        <form className="grid gap-5" noValidate onSubmit={handleSubmit}>
          <div className="grid gap-2">
            <label className="text-sm font-medium" htmlFor="role">
              {t('auth.role')}
            </label>
            <select
              id="role"
              value={role}
              onChange={(event) => setRole(event.target.value as UserRole)}
              className="min-h-12 rounded-lg border border-line bg-surface px-4 text-base"
            >
              {(['office', 'owner', 'operator', 'mechanic'] as const).map((item) => (
                <option key={item} value={item}>
                  {t(`auth.roles.${item}`)}
                </option>
              ))}
            </select>
          </div>
          <FormField
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="username"
            required
            maxLength={10}
            label={t('auth.phone')}
            error={phoneError}
          />
          <FormField
            name="secret"
            type="password"
            autoComplete="current-password"
            required
            label={t(role === 'operator' ? 'auth.pin' : 'auth.password')}
            error={secretError}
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
