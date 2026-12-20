// Adds a machine (staff and owner) or changes one. An engine also gets its hour meter and the hours between
// services; an implement (rotavator, seed drill, straw reaper) has neither, so the engine fields show until an
// implement is picked. Opens in a drawer over the fleet list.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import {
  machineCreateSchema,
  machineUpdateSchema,
  type MachineCreateInput,
  type MachineItem,
  type MachineTypeItem,
  type MachineUpdateInput,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { machineTypeKey } from '../../../lib/machine-icons';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useCreateMachine, useUpdateMachine } from '../machines.api';
import { clearsEngineReadings } from '../machine-type';

/** The boxes hold typed text; the shared schema reads it, so what the form holds before that is unknown. */
type CreateValues = {
  code: string;
  machineTypeId: unknown;
  makeModel?: unknown;
  purchasedOn?: unknown;
  purchaseCost?: unknown;
  engineHours?: unknown;
  lastServiceEngineHours?: unknown;
  serviceIntervalHours?: unknown;
};
type EditValues = {
  makeModel?: unknown;
  purchasedOn?: unknown;
  purchaseCost?: unknown;
  serviceIntervalHours?: unknown;
};

const CREATE_FIELDS = [
  'code',
  'machineTypeId',
  'makeModel',
  'purchasedOn',
  'purchaseCost',
  'engineHours',
  'lastServiceEngineHours',
  'serviceIntervalHours',
] as const;
const EDIT_FIELDS = ['makeModel', 'purchasedOn', 'purchaseCost', 'serviceIntervalHours'] as const;

type MachineFormProps = {
  types: MachineTypeItem[];
  /** The machine being changed; left out to add a new one. */
  machine?: MachineItem;
  onSaved: () => void;
};

export function MachineForm({ types, machine, onSaved }: MachineFormProps) {
  return machine ? (
    <EditForm machine={machine} onSaved={onSaved} />
  ) : (
    <CreateForm types={types} onSaved={onSaved} />
  );
}

function CreateForm({ types, onSaved }: { types: MachineTypeItem[]; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const create = useCreateMachine();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<CreateValues, unknown, MachineCreateInput>({
    resolver: zodResolver(machineCreateSchema),
    defaultValues: {
      code: '',
      machineTypeId: '',
      makeModel: '',
      purchasedOn: '',
      purchaseCost: '',
      engineHours: '',
      lastServiceEngineHours: '',
      serviceIntervalHours: '',
    },
  });
  const { errors } = form.formState;
  const typeId = useWatch({ control: form.control, name: 'machineTypeId' });
  const type = types.find((candidate) => String(candidate.id) === String(typeId));

  async function submit(values: MachineCreateInput) {
    setFormError(null);
    try {
      const saved = await create.mutateAsync(values);
      toast.show('success', t('machines.added', { code: saved.code }));
      onSaved();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, CREATE_FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  const typeField = form.register('machineTypeId', {
    // An implement has no meter or interval, so what was typed for an engine must not travel with it.
    // Picking an engine type keeps readings typed before the type was chosen.
    onChange: (event: { target: { value: string } }) => {
      const picked = types.find((candidate) => String(candidate.id) === event.target.value);
      if (!clearsEngineReadings(picked)) return;
      form.resetField('engineHours');
      form.resetField('lastServiceEngineHours');
      form.resetField('serviceIntervalHours');
    },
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
        error={errors.machineTypeId?.message}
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
        label={t('machines.code')}
        hint={t('machines.codeHint')}
        autoComplete="off"
        error={errors.code?.message}
        {...form.register('code')}
      />
      <FormField
        label={t('machines.makeModel')}
        autoComplete="off"
        error={errors.makeModel?.message}
        {...form.register('makeModel')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={t('machines.purchasedOn')}
          type="date"
          error={errors.purchasedOn?.message}
          {...form.register('purchasedOn')}
        />
        <FormField
          label={t('machines.purchaseCost')}
          inputMode="decimal"
          autoComplete="off"
          error={errors.purchaseCost?.message}
          {...form.register('purchaseCost')}
        />
      </div>
      {(!type || type.hasEngine) && (
        <fieldset className="grid gap-4 rounded-xl border border-line p-4">
          <legend className="px-2 text-sm font-semibold text-ink">{t('machines.engineSection')}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label={t('machines.engineHours')}
              hint={t('machines.engineHoursHint')}
              inputMode="decimal"
              autoComplete="off"
              error={errors.engineHours?.message}
              {...form.register('engineHours')}
            />
            <FormField
              label={t('machines.lastService')}
              hint={t('machines.lastServiceHint')}
              inputMode="decimal"
              autoComplete="off"
              error={errors.lastServiceEngineHours?.message}
              {...form.register('lastServiceEngineHours')}
            />
          </div>
          <FormField
            label={t('machines.interval')}
            hint={type ? t('machines.intervalHint', { hours: type.serviceIntervalHours }) : undefined}
            inputMode="numeric"
            autoComplete="off"
            error={errors.serviceIntervalHours?.message}
            {...form.register('serviceIntervalHours')}
          />
        </fieldset>
      )}
      <button type="submit" disabled={create.isPending} className={ui.primary}>
        {create.isPending ? t('common.saving') : t('machines.save')}
      </button>
    </form>
  );
}

function EditForm({ machine, onSaved }: { machine: MachineItem; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const update = useUpdateMachine(machine.id);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<EditValues, unknown, MachineUpdateInput>({
    resolver: zodResolver(machineUpdateSchema),
    defaultValues: {
      makeModel: machine.makeModel ?? '',
      purchasedOn: machine.purchasedOn ?? '',
      purchaseCost: machine.purchaseCost ?? '',
      // Empty means "the machine type's interval"; only a machine's own interval is shown as typed.
      serviceIntervalHours: machine.hasOwnInterval ? String(machine.serviceIntervalHours) : '',
    },
  });
  const { errors } = form.formState;

  async function submit(values: MachineUpdateInput) {
    setFormError(null);
    try {
      const saved = await update.mutateAsync(values);
      toast.show('success', t('machines.updated', { code: saved.code }));
      onSaved();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, EDIT_FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <p className="text-sm text-muted">
        {t('machines.editing', {
          code: machine.code,
          type: t(`machineTypes.${machineTypeKey(machine.machineType)}`, {
            defaultValue: machine.machineType,
          }),
        })}
      </p>
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <FormField
        label={t('machines.makeModel')}
        autoComplete="off"
        error={errors.makeModel?.message}
        {...form.register('makeModel')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={t('machines.purchasedOn')}
          type="date"
          error={errors.purchasedOn?.message}
          {...form.register('purchasedOn')}
        />
        <FormField
          label={t('machines.purchaseCost')}
          inputMode="decimal"
          autoComplete="off"
          error={errors.purchaseCost?.message}
          {...form.register('purchaseCost')}
        />
      </div>
      {machine.hasEngine && (
        <FormField
          label={t('machines.interval')}
          hint={t('machines.intervalEditHint')}
          inputMode="numeric"
          autoComplete="off"
          error={errors.serviceIntervalHours?.message}
          {...form.register('serviceIntervalHours')}
        />
      )}
      <button type="submit" disabled={update.isPending} className={ui.primary}>
        {update.isPending ? t('common.saving') : t('machines.saveChanges')}
      </button>
    </form>
  );
}
