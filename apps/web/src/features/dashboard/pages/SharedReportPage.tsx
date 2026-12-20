// The page a share link opens: one of the owner's reports for the season, read-only, with no sign-in. It shows only
// what the report allows (sharedReportShows), and a link that has expired or was revoked says so plainly.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { sharedReportShows, type DashboardRange } from '@dharti/shared';
import { Logo } from '../../../components/brand/Logo';
import { InstantDateText } from '../../../components/common/FormattedValue';
import { LanguageToggle } from '../../../components/common/LanguageToggle';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { MachineTable } from '../components/MachineTable';
import { SummaryCards } from '../components/SummaryCards';
import { VillageDuesTable } from '../components/VillageDuesTable';
import { useSharedDues, useSharedMachines, useSharedReport } from '../dashboard.api';

const seasonName = (range: DashboardRange) => range.season?.name ?? '';

export function SharedReportPage() {
  const { t, i18n } = useTranslation();
  const token = useParams().token ?? '';
  const [machinePage, setMachinePage] = useState(1);
  const [duesPage, setDuesPage] = useState(1);
  const shared = useSharedReport(token);
  const report = shared.data?.report;
  const machines = useSharedMachines(
    token,
    machinePage,
    report ? sharedReportShows(report, 'machines') : false,
  );
  const dues = useSharedDues(token, duesPage, report ? sharedReportShows(report, 'dues') : false);

  useEffect(() => {
    document.title = `${t('dashboard.share.pageTitle')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  return (
    <main className="min-h-screen bg-canvas">
      <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 sm:px-8">
        <Logo compact />
        <LanguageToggle />
      </header>
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-8">
        {shared.isPending && (
          <p role="status" className="text-sm text-muted">
            {t('common.loading')}
          </p>
        )}
        {shared.error && (
          <div role="alert" className={`${ui.card} grid gap-2 p-6`}>
            <h1 className="text-xl font-semibold text-ink">{t('dashboard.share.deadTitle')}</h1>
            <p className="text-sm text-muted">
              {shared.error instanceof ApiError && shared.error.status === 404
                ? t('dashboard.share.deadHelp')
                : t('common.error')}
            </p>
          </div>
        )}
        {shared.data && (
          <>
            <div className="grid gap-1">
              <h1 className="text-2xl font-bold tracking-tight text-ink">
                {t(`dashboard.share.reports.${shared.data.report}`)}
              </h1>
              <p className="text-sm text-muted">
                {shared.data.summary && `${seasonName(shared.data.summary.range)} · `}
                {t('dashboard.share.readOnlyUntil')} <InstantDateText at={shared.data.expiresAt} />
              </p>
            </div>
            {shared.data.summary && <SummaryCards summary={shared.data.summary} />}
            {sharedReportShows(shared.data.report, 'machines') && (
              <MachineTable machines={machines} onPageChange={setMachinePage} />
            )}
            {sharedReportShows(shared.data.report, 'dues') && (
              <VillageDuesTable dues={dues} onPageChange={setDuesPage} />
            )}
          </>
        )}
      </div>
    </main>
  );
}
