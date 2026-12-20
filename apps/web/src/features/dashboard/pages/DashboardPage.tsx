// The owner's dashboard: today, the last 7 days or a season; profit and use per machine; dues by village.
// The choices live in the address, so a refresh or a shared link shows the same numbers.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { ChartColumn, Share2 } from 'lucide-react';
import { DASHBOARD_PERIODS, formatDate, type DashboardPeriod, type DashboardRange } from '@dharti/shared';
import { Drawer } from '../../../components/common/Drawer';
import { PageHeader } from '../../../components/common/PageHeader';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { MachineTable } from '../components/MachineTable';
import { SharePanel } from '../components/SharePanel';
import { SummaryCards } from '../components/SummaryCards';
import { VillageDuesTable } from '../components/VillageDuesTable';
import {
  useDashboardMachines,
  useDashboardSummary,
  useVillageDues,
  type DashboardPeriodFilter,
} from '../dashboard.api';

const isPeriod = (value: string | null): value is DashboardPeriod =>
  DASHBOARD_PERIODS.includes(value as DashboardPeriod);

/** "Rabi 2026-27 · 1 Nov 2026 – 30 Apr 2027", or one date for today. */
function describe(range: DashboardRange): string {
  const days =
    range.from === range.until
      ? formatDate(range.from)
      : `${formatDate(range.from)} – ${formatDate(range.until)}`;
  return range.season ? `${range.season.name} · ${days}` : days;
}

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const requested = params.get('period');
  const period: DashboardPeriod = isPeriod(requested) ? requested : 'today';
  const seasonId = period === 'season' ? Number(params.get('seasonId')) || undefined : undefined;
  const filter: DashboardPeriodFilter = seasonId ? { period, seasonId } : { period };
  const idleOnly = params.get('idle') === 'true';
  const machinePage = Math.max(1, Number(params.get('page')) || 1);
  const duesPage = Math.max(1, Number(params.get('duesPage')) || 1);
  const summary = useDashboardSummary(filter);
  const [isSharing, setSharing] = useState(false);
  const machines = useDashboardMachines({ ...filter, idleOnly, page: machinePage });
  const dues = useVillageDues(duesPage);

  useEffect(() => {
    document.title = `${t('dashboard.title')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  /** Sets one choice in the address. A new period or filter starts the machine list on page 1. */
  function change(values: Record<string, string | null>) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const [name, value] of Object.entries(values)) {
        if (value) next.set(name, value);
        else next.delete(name);
      }
      if (!('page' in values) && !('duesPage' in values)) next.delete('page');
      return next;
    });
  }

  const data = summary.data;
  const range = data?.range;
  return (
    <section className="grid gap-8">
      <PageHeader
        title={t('dashboard.title')}
        description={range ? describe(range) : undefined}
        icon={ChartColumn}
        action={
          <button type="button" className={ui.secondary} onClick={() => setSharing(true)}>
            <Share2 className="size-4" aria-hidden />
            {t('dashboard.share.open')}
          </button>
        }
      />
      <div className="grid items-end gap-4 sm:grid-cols-2 lg:max-w-2xl">
        <SelectField
          label={t('dashboard.period')}
          value={period}
          options={DASHBOARD_PERIODS.map((value) => ({ value, label: t(`dashboard.periods.${value}`) }))}
          onChange={(event) =>
            change({ period: event.target.value === 'today' ? null : event.target.value, seasonId: null })
          }
        />
        {period === 'season' && data && data.seasons.length > 0 && (
          <SelectField
            label={t('dashboard.season')}
            value={String(range?.season?.id ?? '')}
            options={data.seasons.map((season) => ({ value: String(season.id), label: season.name }))}
            onChange={(event) => change({ seasonId: event.target.value })}
          />
        )}
      </div>

      {summary.isPending && (
        <p role="status" className="text-sm text-muted">
          {t('common.loading')}
        </p>
      )}
      {summary.error && (
        <div role="alert" className="grid justify-items-start gap-3 text-sm text-danger">
          <p>{summary.error instanceof ApiError ? summary.error.message : t('common.error')}</p>
          <button type="button" className={ui.secondary} onClick={() => void summary.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {data && <SummaryCards summary={data} />}

      <MachineTable
        machines={machines}
        idleOnly={idleOnly}
        onIdleOnlyChange={(next) => change({ idle: next ? 'true' : null })}
        onPageChange={(next) => change({ page: next > 1 ? String(next) : null })}
      />
      <VillageDuesTable
        dues={dues}
        onPageChange={(next) => change({ duesPage: next > 1 ? String(next) : null })}
      />
      <Drawer open={isSharing} title={t('dashboard.share.title')} onClose={() => setSharing(false)}>
        {isSharing && <SharePanel />}
      </Drawer>
    </section>
  );
}
