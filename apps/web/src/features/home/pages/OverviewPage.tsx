// Default shell landing page; feature modules replace the welcome panel with live data.
import { useTranslation } from 'react-i18next';

export function OverviewPage() {
  const { t } = useTranslation();
  return (
    <section className="rounded-card border border-line bg-surface p-6 sm:p-8">
      <p className="text-sm font-semibold text-brand-700">{t('app.name')}</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{t('shell.dashboardTitle')}</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">{t('shell.dashboardText')}</p>
    </section>
  );
}
