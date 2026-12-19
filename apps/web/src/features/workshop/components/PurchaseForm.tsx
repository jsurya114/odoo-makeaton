// Records spare parts that arrived (PS-20): how many, and what one cost. Opens in a drawer over the parts list.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { sparePartPurchaseSchema, type SparePartItem, type SparePartPurchaseInput } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useRecordPurchase } from '../workshop.api';

/** The quantity is typed text until the shared schema reads it. */
type PurchaseFormValues = { quantity: unknown; unitCost: string };
const FIELDS = ['quantity', 'unitCost'] as const;

type PurchaseFormProps = {
  part: Pick<SparePartItem, 'id' | 'partNo' | 'name' | 'onHand' | 'unitCost'>;
  onSaved: () => void;
};

export function PurchaseForm({ part, onSaved }: PurchaseFormProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const recordPurchase = useRecordPurchase(part.id);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<PurchaseFormValues, unknown, SparePartPurchaseInput>({
    resolver: zodResolver(sparePartPurchaseSchema),
    defaultValues: { quantity: '', unitCost: part.unitCost },
  });
  const { errors } = form.formState;

  async function submit(values: SparePartPurchaseInput) {
    setFormError(null);
    try {
      const saved = await recordPurchase.mutateAsync(values);
      toast.show('success', t('workshop.purchaseSaved', { name: saved.name, onHand: saved.onHand }));
      onSaved();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <p className="text-sm text-muted">
        {t('workshop.purchaseFor', { name: part.name, partNo: part.partNo, onHand: part.onHand })}
      </p>
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <FormField
        label={t('workshop.quantity')}
        inputMode="numeric"
        autoComplete="off"
        error={errors.quantity?.message}
        {...form.register('quantity')}
      />
      <FormField
        label={t('workshop.purchaseCost')}
        inputMode="decimal"
        autoComplete="off"
        error={errors.unitCost?.message}
        {...form.register('unitCost')}
      />
      <button type="submit" disabled={recordPurchase.isPending} className={ui.primary}>
        {recordPurchase.isPending ? t('common.saving') : t('workshop.savePurchase')}
      </button>
    </form>
  );
}
