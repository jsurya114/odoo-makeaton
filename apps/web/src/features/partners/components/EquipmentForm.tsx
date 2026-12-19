// A partner lists equipment they own for the office to approve. An engine (tractor, harvester) also gets its hour
// meter and its last service; an implement has neither. Opens in a drawer over the partner's equipment list.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import {
  EQUIPMENT_CONDITIONS,
  MAX_EQUIPMENT_QUANTITY,
  equipmentCreateSchema,
  type EquipmentCondition,
  type EquipmentCreateInput,
  type MachineTypeItem,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useAddEquipment } from '../partners.api';

/** The boxes hold typed text; the shared schema reads it, so what the form holds before that is unknown. */
type Values = {
  machineTypeId: unknown;
  makeModel: string;
  quantity: unknown;
  purchaseYear?: unknown;
  registrationNo?: unknown;
  condition: EquipmentCondition;
  engineHours?: unknown;
  lastServiceOn?: unknown;
  lastServiceEngineHours?: unknown;
  notes?: unknown;
};
const FIELDS = [
  'machineTypeId',
  'makeModel',
  'quantity',
  'purchaseYear',
  'registrationNo',
  'condition',
  'engineHours',
  'lastServiceOn',
  'lastServiceEngineHours',
  'notes',
] as const;
const ENGINE_FIELDS = ['engineHours', 'lastServiceOn', 'lastServiceEngineHours'] as const;

export function EquipmentForm({ types, onSaved }: { types: MachineTypeItem[]; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const add = useAddEquipment();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values, unknown, EquipmentCreateInput>({
    resolver: zodResolver(equipmentCreateSchema),
    defaultValues: {
      machineTypeId: '',
      makeModel: '',
      quantity: '1',
      purchaseYear: '',
      registrationNo: '',
      condition: 'good',
      engineHours: '',
      lastServiceOn: '',
      lastServiceEngineHours: '',
      notes: '',
    },
  });
  const { errors } = form.formState;
  const message = (name: (typeof FIELDS)[number]) => errors[name]?.message;
  const typeId = useWatch({ control: form.control, name: 'machineTypeId' });
  const type = types.find((candidate) => String(candidate.id) === String(typeId));

  async function submit(values: EquipmentCreateInput) {
    setFormError(null);
    try {
      await add.mutateAsync(values);
      toast.show('success', t('partners.equipmentSent'));
      onSaved();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  // An implement has no meter or service, so what was typed for an engine must not travel with it.
  const typeField = form.register('machineTypeId', {
    onChange: () => ENGINE_FIELDS.forEach((name) => form.resetField(name)),
  });

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <SelectField
        label={t('machines.type')}
        error={message('machineTypeId')}
        options={[
          { value: '', label: t('machines.chooseType') },
          ...types.map((option) => ({
            value: String(option.id),
            label: t(`machineTypes.${option.code}`, { defaultValue: option.name }),
          })),
        ]}
        {...typeField}
      />
      <FormField
        label={t('machines.makeModel')}
        hint={t('partners.makeModelHint')}
        autoComplete="off"
        error={message('makeModel')}
        {...form.register('makeModel')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={t('partners.quantity')}
          hint={t('partners.quantityHint', { count: MAX_EQUIPMENT_QUANTITY })}
          type="number"
          min={1}
          max={MAX_EQUIPMENT_QUANTITY}
          inputMode="numeric"
          error={message('quantity')}
          {...form.register('quantity')}
        />
        <SelectField
          label={t('partners.condition')}
          error={message('condition')}
          options={EQUIPMENT_CONDITIONS.map((value) => ({ value, label: t(`partners.conditions.${value}`) }))}
          {...form.register('condition')}
        />
        <FormField
          label={t('partners.purchaseYear')}
          inputMode="numeric"
          maxLength={4}
          autoComplete="off"
          error={message('purchaseYear')}
          {...form.register('purchaseYear')}
        />
        <FormField
          label={t('partners.registrationNo')}
          hint={t('partners.registrationNoHint')}
          autoComplete="off"
          error={message('registrationNo')}
          {...form.register('registrationNo')}
        />
      </div>
      {type?.hasEngine && (
        <fieldset className="grid gap-4 rounded-xl border border-line p-4">
          <legend className="px-2 text-sm font-semibold text-ink">{t('machines.engineSection')}</legend>
          <FormField
            label={t('machines.engineHours')}
            hint={t('machines.engineHoursHint')}
            inputMode="decimal"
            autoComplete="off"
            error={message('engineHours')}
            {...form.register('engineHours')}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label={t('partners.lastServiceOn')}
              type="date"
              error={message('lastServiceOn')}
              {...form.register('lastServiceOn')}
            />
            <FormField
              label={t('machines.lastService')}
              hint={t('machines.lastServiceHint')}
              inputMode="decimal"
              autoComplete="off"
              error={message('lastServiceEngineHours')}
              {...form.register('lastServiceEngineHours')}
            />
          </div>
        </fieldset>
      )}
      <FormField
        label={t('partners.notes')}
        hint={t('partners.notesHint')}
        autoComplete="off"
        error={message('notes')}
        {...form.register('notes')}
      />
      <button type="submit" disabled={add.isPending} className={ui.primary}>
        {add.isPending ? t('common.saving') : t('partners.sendForApproval')}
      </button>
    </form>
  );
}
