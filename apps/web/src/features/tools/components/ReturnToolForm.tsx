// Takes a tool back: the checklist beside what was seen when it went out, its condition, the damage with its
// charge, and how the rest of the deposit is handed back. Saving shows the settlement slip.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, useWatch } from 'react-hook-form';
import {
  TOOL_CONDITIONS,
  toolCheckoutReturnSchema,
  type PaymentMethod,
  type ToolCheckInput,
  type ToolCheckoutItem,
  type ToolCheckoutReturnInput,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { InstantDateTimeText, MoneyText } from '../../../components/common/FormattedValue';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useReturnTool } from '../tools.api';
import { ChecklistFields, freshChecklist } from './ChecklistFields';
import { MoneyMethodFields } from './MoneyMethodFields';

const FIELDS = ['conditionIn', 'damageNote', 'damageCharge', 'refundReference'] as const;

type ReturnFormValues = {
  conditionIn: ToolCheckoutReturnInput['conditionIn'];
  damageNote?: string | undefined;
  damageCharge?: string | undefined;
  inspection: ToolCheckInput[];
  refundMethod?: PaymentMethod;
  refundReference?: string;
};

type ReturnToolFormProps = { checkout: ToolCheckoutItem; onSettled: (checkout: ToolCheckoutItem) => void };

export function ReturnToolForm({ checkout, onSettled }: ReturnToolFormProps) {
  const { t } = useTranslation();
  const takeBack = useReturnTool(checkout.id);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<ReturnFormValues, unknown, ToolCheckoutReturnInput>({
    resolver: zodResolver(toolCheckoutReturnSchema),
    defaultValues: {
      conditionIn: 'good',
      damageNote: '',
      damageCharge: '0',
      inspection: freshChecklist(),
      refundMethod: 'cash',
      refundReference: '',
    },
  });
  const { errors } = form.formState;
  const refundMethod = useWatch({ control: form.control, name: 'refundMethod' });

  async function submit(values: ToolCheckoutReturnInput) {
    setFormError(null);
    try {
      onSettled(await takeBack.mutateAsync(values));
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <div className="grid gap-1 rounded-2xl bg-canvas p-4 text-sm">
        <p className="font-semibold">
          {checkout.toolCode} · {checkout.farmerName}
        </p>
        <p className="text-muted">
          {t('tools.due')}: <InstantDateTimeText at={checkout.dueBackAt} />
        </p>
        {checkout.lateDays > 0 && (
          <p className="font-medium text-danger">
            {t('tools.late', { count: checkout.lateDays })}: <MoneyText amount={checkout.lateFee} />
          </p>
        )}
        <p className="text-muted">
          {t('tools.deposit')}: <MoneyText amount={checkout.depositAmount} />
          {checkout.depositMethod && ` · ${t(`tools.methods.${checkout.depositMethod}`)}`}
        </p>
      </div>
      <Controller
        control={form.control}
        name="inspection"
        render={({ field }) => (
          <ChecklistFields
            value={field.value}
            onChange={field.onChange}
            noteError={(index) => errors.inspection?.[index]?.note?.message}
            lent={checkout.inspection}
          />
        )}
      />
      <SelectField
        label={t('tools.conditionIn')}
        error={errors.conditionIn?.message}
        options={TOOL_CONDITIONS.map((value) => ({ value, label: t(`tools.conditions.${value}`) }))}
        {...form.register('conditionIn')}
      />
      <FormField
        label={t('tools.damageNote')}
        hint={t('tools.damageHint')}
        autoComplete="off"
        error={errors.damageNote?.message}
        {...form.register('damageNote')}
      />
      <FormField
        label={t('tools.damageCharge')}
        inputMode="decimal"
        autoComplete="off"
        error={errors.damageCharge?.message}
        {...form.register('damageCharge')}
      />
      {Number(checkout.depositAmount) > 0 && (
        <>
          <p className="text-sm text-muted">{t('tools.refundHint')}</p>
          <MoneyMethodFields
            label={t('tools.refundMethod')}
            method={refundMethod}
            methodField={form.register('refundMethod')}
            referenceField={form.register('refundReference')}
            methodError={errors.refundMethod?.message}
            referenceError={errors.refundReference?.message}
          />
        </>
      )}
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <button type="submit" disabled={takeBack.isPending} className={ui.primary}>
        {t(takeBack.isPending ? 'common.saving' : 'tools.confirmReturn')}
      </button>
    </form>
  );
}
