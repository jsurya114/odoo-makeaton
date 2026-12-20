// What was recorded on a job card, and, once the farmer confirms, what the bill will count. Shared by the
// operator's job screen and the office's review screen.
import { useTranslation } from 'react-i18next';
import type { JobCardItem } from '@dharti/shared';
import { MoneyText } from '../../../components/common/FormattedValue';

/** One label and value in a job summary. Also used for a finish still waiting on the phone. */
export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

export function JobSummary({ card }: { card: JobCardItem }) {
  const { t } = useTranslation();
  return (
    <dl className="grid gap-2 rounded-card border border-line bg-surface shadow-card p-4 text-sm">
      <Row label={t('jobs.meterStart')} value={card.hourMeterStart} />
      {card.hourMeterEnd && <Row label={t('jobs.meterEnd')} value={card.hourMeterEnd} />}
      {card.areaCoveredAcres && (
        <Row label={t('jobs.areaCovered')} value={t('jobs.acres', { acres: card.areaCoveredAcres })} />
      )}
      {card.downtimeMinutes > 0 && (
        <Row
          label={t('jobs.stuckMinutes')}
          value={`${card.downtimeMinutes} · ${card.downtimeReason ?? ''}`}
        />
      )}
      {card.billableQuantity && (
        <div className="flex justify-between gap-4">
          <dt className="text-muted">{t('jobs.billable')}</dt>
          <dd className="text-right font-medium">
            {card.billableQuantity} {t(`jobs.units.${card.billingUnit}`)} ×{' '}
            <MoneyText amount={card.quotedRate} />
          </dd>
        </div>
      )}
    </dl>
  );
}
