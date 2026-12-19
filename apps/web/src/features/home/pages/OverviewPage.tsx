// Default shell landing page; feature modules replace the welcome panel with live data.
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { useCurrentUser } from '../../auth/auth.api';

export function OverviewPage() {
  const { t } = useTranslation();
  const { data: session } = useCurrentUser();
  // An operator's home is their day of jobs, and the owner's is the dashboard.
  if (session?.user.role === 'operator') return <Navigate to="/jobs" replace />;
  if (session?.user.role === 'owner') return <Navigate to="/dashboard" replace />;
  return (
    <section className="rounded-card border border-line bg-surface p-6 sm:p-8">
      <p className="text-sm font-semibold text-brand-700">{t('app.name')}</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{t('shell.dashboardTitle')}</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">{t('shell.dashboardText')}</p>
    </section>
  );
}
