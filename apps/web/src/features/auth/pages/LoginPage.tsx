// Authentication entry screen posts credentials to the API and never stores tokens in the browser.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  ArrowRight,
  CalendarDays,
  Languages,
  ListOrdered,
  Lock,
  Phone,
  Tractor,
  UserRound,
} from 'lucide-react';
import { loginSchema, type LoginInput } from '@dharti/shared';
import heroDesktop from '../../../assets/hero-harvest.webp';
import heroPhone from '../../../assets/hero-field-phone.webp';
import { Logo } from '../../../components/brand/Logo';
import { FormField } from '../../../components/common/FormField';
import { LanguageToggle } from '../../../components/common/LanguageToggle';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { useLogin } from '../auth.api';

type LoginMethod = 'staff' | 'operator';

const POINTS = [
  { key: 'board', icon: CalendarDays },
  { key: 'queue', icon: ListOrdered },
  { key: 'language', icon: Languages },
] as const;

export function LoginPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const login = useLogin();
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('staff');
  const [isSubmitting, setSubmitting] = useState(false);
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { phone: '', secret: '' },
  });
  const phoneField = form.register('phone');
  const { ref: phoneRef, ...phoneInput } = phoneField;
  const credentialField = form.register('secret');
  const { ref: credentialRef, ...credentialInput } = credentialField;
  const credentialError = form.formState.errors.secret;

  useEffect(() => {
    document.title = `${t('auth.title')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  async function handleSubmit(credentials: LoginInput) {
    login.reset();
    setSubmitting(true);
    try {
      await login.mutateAsync(credentials);
      navigate('/', { replace: true });
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.fields.phone) form.setError('phone', { type: 'server', message: error.fields.phone });
        if (error.fields.secret) form.setError('secret', { type: 'server', message: error.fields.secret });
      }
    } finally {
      setSubmitting(false);
    }
  }

  function chooseMethod(next: LoginMethod) {
    const phone = form.getValues('phone');
    setLoginMethod(next);
    form.reset({ phone, secret: '' });
  }

  return (
    <main className="min-h-screen w-full bg-surface lg:grid lg:grid-cols-[1.15fr_1fr]">
      {/* Desktop: a harvest photo with the promise of the product. */}
      <section aria-hidden="true" className="relative hidden overflow-hidden bg-brand-900 lg:block">
        <img
          src={heroDesktop}
          alt=""
          className="absolute inset-0 size-full animate-fade object-cover object-[30%_center]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-900 via-brand-900/35 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-white/10" />
        <div className="absolute left-10 top-10 rounded-2xl bg-white/85 px-4 py-2.5 shadow-lift backdrop-blur">
          <Logo compact />
        </div>
        <LivePreview />
        <div className="absolute inset-x-10 bottom-10 grid animate-rise gap-8 text-white">
          <p className="w-fit rounded-full border border-gold/50 bg-gold/20 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-gold-100 backdrop-blur">
            {t('auth.hero.eyebrow')}
          </p>
          <h2 className="max-w-xl text-[2.6rem] font-bold leading-[1.1] tracking-tight xl:text-5xl">
            {t('auth.hero.line1')}
            <br />
            <span className="text-gold-100">{t('auth.hero.line2')}</span>
          </h2>
          <ul className="grid max-w-2xl grid-cols-3 gap-3">
            {POINTS.map(({ key, icon: Icon }) => (
              <li
                key={key}
                className="grid gap-3 rounded-2xl border border-white/15 bg-white/10 p-4 text-sm font-medium backdrop-blur-md"
              >
                <span className="grid size-10 place-items-center rounded-xl bg-white/15">
                  <Icon className="size-5" />
                </span>
                {t(`auth.hero.points.${key}`)}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Phone: the photo becomes a header, and the form sits on a sheet that overlaps it. */}
      <div className="relative h-64 overflow-hidden sm:h-80 lg:hidden">
        <img src={heroPhone} alt="" className="absolute inset-0 size-full object-cover object-bottom" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-white/30" />
        <div className="absolute left-4 top-4 rounded-2xl bg-white/80 px-3 py-2 backdrop-blur">
          <Logo compact />
        </div>
        <div className="absolute right-4 top-4">
          <LanguageToggle tone="glass" />
        </div>
      </div>

      <section className="relative -mt-8 flex min-h-[calc(100vh-14rem)] flex-col rounded-t-[2rem] bg-surface px-5 pb-10 pt-8 sm:px-10 lg:mt-0 lg:min-h-screen lg:rounded-none lg:px-14">
        <div className="hidden justify-end lg:flex">
          <LanguageToggle />
        </div>
        <div className="mx-auto my-auto w-full max-w-md animate-rise">
          <div className="mb-8 grid gap-2">
            <span className="hidden lg:block">
              <Logo />
            </span>
            <h1 className="text-3xl font-bold tracking-tight text-ink lg:mt-10">{t('auth.title')}</h1>
            <p className="text-sm text-muted">{t('auth.subtitle')}</p>
          </div>
          <form className="grid gap-5" noValidate onSubmit={form.handleSubmit(handleSubmit)}>
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-semibold text-ink">{t('auth.role')}</legend>
              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-canvas p-1.5">
                {(['staff', 'operator'] as const).map((method) => {
                  const Icon = method === 'staff' ? UserRound : Tractor;
                  const checked = loginMethod === method;
                  return (
                    <label
                      key={method}
                      className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus ${
                        checked ? 'bg-surface text-brand-700 shadow-card' : 'text-muted hover:text-ink'
                      }`}
                    >
                      <input
                        type="radio"
                        name="login-method"
                        value={method}
                        checked={checked}
                        onChange={() => chooseMethod(method)}
                        className="sr-only"
                      />
                      <Icon className="size-4" aria-hidden />
                      {t(`auth.loginMethods.${method}`)}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <FormField
              {...phoneInput}
              inputRef={phoneRef}
              type="tel"
              inputMode="numeric"
              autoComplete="username"
              required
              maxLength={10}
              label={t('auth.phone')}
              startIcon={<Phone className="size-5" aria-hidden />}
              error={
                form.formState.errors.phone
                  ? form.formState.errors.phone.type === 'server'
                    ? form.formState.errors.phone.message
                    : t('auth.phoneError')
                  : undefined
              }
            />
            <FormField
              {...credentialInput}
              inputRef={credentialRef}
              type="password"
              inputMode={loginMethod === 'operator' ? 'numeric' : undefined}
              autoComplete="current-password"
              required
              label={t(loginMethod === 'operator' ? 'auth.pin' : 'auth.password')}
              startIcon={<Lock className="size-5" aria-hidden />}
              error={
                credentialError
                  ? credentialError.type === 'server'
                    ? credentialError.message
                    : t(loginMethod === 'operator' ? 'auth.pinError' : 'auth.passwordError')
                  : undefined
              }
            />
            {login.error && (
              <p
                role="alert"
                className="rounded-xl border border-red-100 bg-status-danger-bg p-3 text-sm text-danger"
              >
                {login.error instanceof ApiError ? login.error.message : t('auth.signInError')}
              </p>
            )}
            <button type="submit" disabled={isSubmitting} className={`${ui.primary} mt-1 min-h-12 text-base`}>
              {t(isSubmitting ? 'auth.signingIn' : 'auth.signIn')}
              {!isSubmitting && <ArrowRight className="size-5" aria-hidden />}
            </button>
          </form>
          <p className="mt-8 text-center text-xs text-muted">{t('auth.footer')}</p>
        </div>
      </section>
    </main>
  );
}

/** A small floating card that hints at the live board. Decorative: it carries no real data. */
function LivePreview() {
  const { t } = useTranslation();
  const bars = [
    { left: '6%', width: '38%', tone: 'bg-brand-600' },
    { left: '50%', width: '28%', tone: 'bg-brand-200' },
    { left: '20%', width: '30%', tone: 'bg-gold' },
    { left: '58%', width: '34%', tone: 'bg-brand-600' },
    { left: '4%', width: '22%', tone: 'bg-brand-200' },
    { left: '34%', width: '44%', tone: 'bg-brand-600' },
  ];
  return (
    <div className="absolute right-10 top-24 hidden w-72 animate-rise rounded-2xl border border-white/40 bg-white/85 p-4 shadow-lift backdrop-blur-md [animation-delay:250ms] xl:block">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-semibold text-ink">{t('auth.hero.preview')}</span>
        <span className="flex items-center gap-1.5 rounded-full bg-gold-50 px-2 py-0.5 text-xs font-semibold text-gold-700">
          <span className="size-1.5 animate-pulse-dot rounded-full bg-gold" />
          {t('board.live')}
        </span>
      </div>
      <div className="grid gap-2">
        {[0, 1, 2].map((row) => (
          <div key={row} className="relative h-5 rounded-md bg-canvas">
            {bars.slice(row * 2, row * 2 + 2).map((bar) => (
              <span
                key={bar.left}
                className={`absolute inset-y-1 rounded ${bar.tone}`}
                style={{ left: bar.left, width: bar.width }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
