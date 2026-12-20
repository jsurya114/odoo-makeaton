// The sign-up side of the sign-in page. One person picks who they are: a farmer (their own page), a partner (signed
// in at once), or staff or an operator (a request the owner approves). Each choice says what happens next.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { SignupRole } from '@dharti/shared';
import { PartnerSignUpForm } from './PartnerSignUpForm';
import { RequestAccessForm } from './RequestAccessForm';

type Choice = 'partner' | SignupRole;
const CHOICES: Choice[] = ['partner', 'staff', 'operator'];
const CHOICE_CLASS =
  'inline-flex min-h-11 items-center justify-center rounded-xl border px-3 text-sm transition';

export function SignUpPanel({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<Choice>('partner');

  return (
    <div className="grid gap-5">
      <div role="group" aria-label={t('auth.whoAreYou')} className="grid grid-cols-2 gap-2">
        <Link
          to="/signup"
          className={`${CHOICE_CLASS} border-line bg-surface text-ink hover:border-brand-200 hover:bg-brand-50`}
        >
          {t('auth.roles.farmer')}
        </Link>
        {CHOICES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={choice === value}
            className={`${CHOICE_CLASS} ${
              choice === value
                ? 'border-brand-600 bg-brand-600 text-white'
                : 'border-line bg-surface text-ink hover:border-brand-200 hover:bg-brand-50'
            }`}
            onClick={() => setChoice(value)}
          >
            {t(`auth.roles.${value}`)}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted">{t(`auth.roleHelp.${choice}`)}</p>
      {/* A new key per choice, so a half-filled form never carries over to another role. */}
      {choice === 'partner' ? (
        <PartnerSignUpForm />
      ) : (
        <RequestAccessForm key={choice} role={choice} onDone={onDone} />
      )}
    </div>
  );
}
