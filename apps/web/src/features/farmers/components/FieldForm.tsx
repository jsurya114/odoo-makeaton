// Adds a field to a farmer. The size can be typed in acres or bigha; the API converts it for the village's district.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  AREA_UNITS,
  fieldCreateSchema,
  type AreaUnit,
  type FieldCreateInput,
  type VillageItem,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { useAddField, type FarmerScope } from '../farmers.api';
import { VillagePicker } from './VillagePicker';

/** What the form holds while it is filled in. Ids and sizes are typed text until the shared schema reads them. */
type FieldFormValues = { villageId: unknown; label: string; enteredArea: unknown; enteredUnit: AreaUnit };

/** Props: the farmer, and the village the form starts with (their own). */
type FieldFormProps = { farmerId: FarmerScope; defaultVillage: Pick<VillageItem, 'id' | 'name' | 'nameHi'> };

export function FieldForm({ farmerId, defaultVillage }: FieldFormProps) {
  const { t } = useTranslation();
  const addField = useAddField(farmerId);
  const [village, setVillage] = useState<Pick<VillageItem, 'id' | 'name' | 'nameHi'> | null>(defaultVillage);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<FieldFormValues, unknown, FieldCreateInput>({
    resolver: zodResolver(fieldCreateSchema),
    defaultValues: { villageId: defaultVillage.id, label: '', enteredArea: '', enteredUnit: 'bigha' },
  });
  const { errors } = form.formState;
  const unit = form.watch('enteredUnit');

  async function submit(values: FieldCreateInput) {
    setFormError(null);
    try {
      await addField.mutateAsync(values);
      form.reset({ ...form.getValues(), label: '', enteredArea: '' });
    } catch (error: unknown) {
      if (!(error instanceof ApiError)) return setFormError(t('common.error'));
      const known = ['villageId', 'label', 'enteredArea'] as const;
      known.forEach(
        (name) => error.fields[name] && form.setError(name, { type: 'server', message: error.fields[name] }),
      );
      if (!known.some((name) => error.fields[name])) setFormError(error.message);
    }
  }

  function chooseVillage(next: VillageItem | null) {
    setVillage(next);
    form.setValue('villageId', next ? next.id : '', { shouldValidate: form.formState.isSubmitted });
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <h2 className="text-lg font-bold">{t('fields.add')}</h2>
      <FormField
        label={t('fields.label')}
        placeholder={t('fields.labelHint')}
        error={errors.label?.message}
        {...form.register('label')}
      />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <FormField
          label={t('fields.size')}
          inputMode="decimal"
          hint={unit === 'bigha' ? t('fields.bighaHint') : undefined}
          error={errors.enteredArea?.message}
          {...form.register('enteredArea')}
        />
        <SelectField
          label={t('fields.unit')}
          options={AREA_UNITS.map((value) => ({ value, label: t(`fields.units.${value}`) }))}
          error={errors.enteredUnit?.message}
          {...form.register('enteredUnit')}
        />
      </div>
      <VillagePicker
        label={t('fields.village')}
        value={village}
        onChange={chooseVillage}
        error={errors.villageId?.message}
      />
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <button
        type="submit"
        disabled={addField.isPending}
        className="min-h-12 rounded-xl bg-brand-600 shadow-button transition hover:bg-brand-700 px-5 font-medium text-white disabled:opacity-60"
      >
        {addField.isPending ? t('common.saving') : t('fields.save')}
      </button>
    </form>
  );
}
