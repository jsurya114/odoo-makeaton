// English and Hindi as two buttons, so switching is one tap and the current language is always visible.
import { useTranslation } from 'react-i18next';

const LANGUAGES = [
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'हिंदी' },
] as const;

export function LanguageToggle({ tone = 'light' }: { tone?: 'light' | 'glass' }) {
  const { t, i18n } = useTranslation();
  const current = i18n.resolvedLanguage === 'hi' ? 'hi' : 'en';
  const frame = tone === 'glass' ? 'border-white/40 bg-white/70 backdrop-blur' : 'border-line bg-surface';
  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className={`inline-flex rounded-full border p-1 ${frame}`}
    >
      {LANGUAGES.map((language) => (
        <button
          key={language.code}
          type="button"
          lang={language.code}
          aria-pressed={current === language.code}
          onClick={() => void i18n.changeLanguage(language.code)}
          className={`min-h-8 rounded-full px-3 text-sm font-semibold transition ${
            current === language.code
              ? 'bg-brand-600 text-white shadow-sm'
              : 'text-brand-700 hover:bg-brand-50'
          }`}
        >
          {language.label}
        </button>
      ))}
    </div>
  );
}
