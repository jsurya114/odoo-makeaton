// Table cells that the partner's equipment list and the office review list both show.
import { useTranslation } from 'react-i18next';
import type { EquipmentItem } from '@dharti/shared';
import { DateText } from '../../../components/common/FormattedValue';
import { StatusBadge, type StatusTone } from '../../../components/common/StatusBadge';
import { MachineIcon, machineTypeKey } from '../../../lib/machine-icons';

const TONES: Record<EquipmentItem['status'], StatusTone> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
};

/** The make and model with the kind of machine, its registration number and how many. */
export function EquipmentName({ item }: { item: EquipmentItem }) {
  const { t } = useTranslation();
  const type = t(`machineTypes.${machineTypeKey(item.machineType)}`, { defaultValue: item.machineType });
  return (
    <span className="flex items-center gap-3">
      <MachineIcon
        type={machineTypeKey(item.machineType)}
        className="size-5 shrink-0 text-brand-600 max-xl:hidden"
      />
      <span className="grid gap-1">
        <span className="font-medium">{item.makeModel}</span>
        <span className="text-xs text-muted">
          {[t('partners.units', { count: item.quantity, type }), item.registrationNo]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
    </span>
  );
}

/** The review status, with what came of it: the machine codes and share, or the reason it was rejected. */
export function EquipmentStatusCell({ item }: { item: EquipmentItem }) {
  const { t } = useTranslation();
  return (
    <span className="grid justify-items-start gap-1 max-xl:justify-items-end">
      <StatusBadge label={t(`partners.statuses.${item.status}`)} tone={TONES[item.status]} />
      {item.status === 'approved' && (
        <span className="text-xs text-muted">
          {t('partners.approvedAs', {
            codes: item.machineCodes.join(', '),
            share: Number(item.sharePercent),
          })}
        </span>
      )}
      {item.status === 'rejected' && <span className="text-xs text-danger">{item.rejectReason}</span>}
    </span>
  );
}

/** The meter and the last service (reading and date) of an engine, in one cell; a dash for an implement. */
export function EquipmentMeter({ item }: { item: EquipmentItem }) {
  const { t } = useTranslation();
  if (item.engineHours === null) return <span className="text-muted">–</span>;
  return (
    <span className="grid gap-1">
      <span>{t('workshop.hours', { hours: Number(item.engineHours) })}</span>
      {item.lastServiceEngineHours !== null && (
        <span className="text-xs text-muted">
          {t('partners.lastServiceAt', { hours: Number(item.lastServiceEngineHours) })}
        </span>
      )}
      {item.lastServiceOn && (
        <span className="text-xs text-muted">
          <DateText date={item.lastServiceOn} />
        </span>
      )}
    </span>
  );
}
