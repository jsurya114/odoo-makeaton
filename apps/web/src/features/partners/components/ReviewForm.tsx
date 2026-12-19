// The owner or staff approve a partner's listing with the partner's share of each bill, or reject it with a reason.
// Approving adds one machine per unit to the fleet, so it can be booked at once.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  DEFAULT_PARTNER_SHARE,
  equipmentApproveSchema,
  equipmentRejectSchema,
  type EquipmentApproveInput,
  type EquipmentItem,
  type EquipmentRejectInput,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useApproveEquipment, useRejectEquipment } from '../partners.api';
import { EquipmentMeter, EquipmentName } from './EquipmentCells';

type Props = { item: EquipmentItem; onSaved: () => void };

/** What the reviewer checks before deciding. */
function Summary({ item }: { item: EquipmentItem }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-3 rounded-xl border border-line bg-canvas p-4 text-sm">
      <EquipmentName item={item} />
      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="text-muted">{t('partners.partner')}</dt>
          <dd className="font-medium">{item.partnerName}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('partners.condition')}</dt>
          <dd className="font-medium">{t(`partners.conditions.${item.condition}`)}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('workshop.engineHours')}</dt>
          <dd className="font-medium">
            <EquipmentMeter item={item} />
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t('partners.purchaseYear')}</dt>
          <dd className="font-medium">{item.purchaseYear ?? '–'}</dd>
        </div>
      </dl>
      {item.notes && <p className="text-muted">{item.notes}</p>}
    </div>
  );
}

export function ApproveForm({ item, onSaved }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const approve = useApproveEquipment(item.id);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<{ sharePercent: unknown }, unknown, EquipmentApproveInput>({
    resolver: zodResolver(equipmentApproveSchema),
    defaultValues: { sharePercent: String(DEFAULT_PARTNER_SHARE) },
  });

  async function submit(values: EquipmentApproveInput) {
    setFormError(null);
    try {
      const saved = await approve.mutateAsync(values);
      toast.show('success', t('partners.approved', { codes: saved.machineCodes.join(', ') }));
      onSaved();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, ['sharePercent']))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <Summary item={item} />
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <FormField
        label={t('partners.sharePercent')}
        hint={t('partners.sharePercentHint')}
        type="number"
        min={1}
        max={100}
        inputMode="numeric"
        error={form.formState.errors.sharePercent?.message}
        {...form.register('sharePercent')}
      />
      <button type="submit" disabled={approve.isPending} className={ui.primary}>
        {approve.isPending ? t('common.saving') : t('partners.approve')}
      </button>
    </form>
  );
}

export function RejectForm({ item, onSaved }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const reject = useRejectEquipment(item.id);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<EquipmentRejectInput>({
    resolver: zodResolver(equipmentRejectSchema),
    defaultValues: { reason: '' },
  });

  async function submit(values: EquipmentRejectInput) {
    setFormError(null);
    try {
      await reject.mutateAsync(values);
      toast.show('success', t('partners.rejected'));
      onSaved();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, ['reason']))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <Summary item={item} />
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <FormField
        label={t('partners.rejectReason')}
        hint={t('partners.rejectReasonHint')}
        autoComplete="off"
        error={form.formState.errors.reason?.message}
        {...form.register('reason')}
      />
      <button type="submit" disabled={reject.isPending} className={ui.secondary}>
        {reject.isPending ? t('common.saving') : t('partners.reject')}
      </button>
    </form>
  );
}
