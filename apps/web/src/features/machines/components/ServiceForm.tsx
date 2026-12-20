// Records a service that has just been done on an engine. The meter at the service defaults to the meter now;
// the database then counts the hours since service from that reading. Opens in a drawer over the fleet list.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { machineServiceSchema, type MachineItem, type MachineServiceInput } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useRecordService } from '../machines.api';

type ServiceValues = { engineHours?: unknown; note?: unknown };
const FIELDS = ['engineHours', 'note'] as const;

export function ServiceForm({ machine, onSaved }: { machine: MachineItem; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const record = useRecordService(machine.id);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<ServiceValues, unknown, MachineServiceInput>({
    resolver: zodResolver(machineServiceSchema),
    defaultValues: { engineHours: '', note: '' },
  });
  const { errors } = form.formState;

  async function submit(values: MachineServiceInput) {
    setFormError(null);
    try {
      const saved = await record.mutateAsync(values);
      toast.show('success', t('machines.serviceSaved', { code: saved.code }));
      onSaved();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <p className="text-sm text-muted">
        {t('machines.serviceFor', {
          code: machine.code,
          hours: Number(machine.engineHours),
          since: Number(machine.hoursSinceService),
          interval: machine.serviceIntervalHours,
        })}
      </p>
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <FormField
        label={t('machines.serviceReading')}
        hint={t('machines.serviceReadingHint', { hours: Number(machine.engineHours) })}
        inputMode="decimal"
        autoComplete="off"
        error={errors.engineHours?.message}
        {...form.register('engineHours')}
      />
      <FormField
        label={t('machines.serviceNote')}
        hint={t('machines.serviceNoteHint')}
        autoComplete="off"
        error={errors.note?.message}
        {...form.register('note')}
      />
      <button type="submit" disabled={record.isPending} className={ui.primary}>
        {record.isPending ? t('common.saving') : t('machines.saveService')}
      </button>
    </form>
  );
}
