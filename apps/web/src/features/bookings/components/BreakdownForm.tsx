// Reports a machine that broke down, then shows what happened to its jobs: which farmers were moved to another
// machine, and which are back on the waiting list and must be called.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Phone } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { breakdownSchema, idParamsSchema, indiaLocalToInstant, type BreakdownResult } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { checkInput } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useReportBreakdown, type Machine } from '../bookings.api';

const DEFAULT_HOURS = 24;
const machineSchema = z.object({ machineId: idParamsSchema.shape.id });

export function BreakdownForm({ machines, onDone }: { machines: Machine[]; onDone: () => void }) {
  const { t } = useTranslation();
  const report = useReportBreakdown();
  const [refusal, setRefusal] = useState<string | null>(null);
  const form = useForm({
    defaultValues: { machineId: '', description: '', startsAt: '', hours: String(DEFAULT_HOURS) },
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit(async ({ machineId, description, startsAt, hours }) => {
    setRefusal(null);
    const machine = checkInput(machineSchema, { machineId: machineId || undefined }, form.setError);
    const breakdown = checkInput(
      breakdownSchema,
      { description, startsAt: indiaLocalToInstant(startsAt), hours: Number(hours) },
      form.setError,
    );
    if (!machine || !breakdown) return;
    try {
      await report.mutateAsync({ ...machine, ...breakdown });
    } catch (error: unknown) {
      setRefusal(error instanceof ApiError ? error.message : t('common.error'));
    }
  });

  if (report.data) return <BreakdownOutcome result={report.data} onDone={onDone} />;
  return (
    <form className="grid gap-5" noValidate onSubmit={(event) => void submit(event)}>
      <SelectField
        label={t('board.breakdown.machine')}
        error={errors.machineId?.message}
        options={[
          { value: '', label: t('board.form.choose') },
          ...machines.map((machine) => ({
            value: String(machine.id),
            label: `${machine.code} · ${t(`machineTypes.${machine.type}`, { defaultValue: machine.type })}`,
          })),
        ]}
        {...form.register('machineId')}
      />
      <FormField
        label={t('board.breakdown.description')}
        error={errors.description?.message}
        {...form.register('description')}
      />
      <FormField
        label={t('board.breakdown.start')}
        type="datetime-local"
        hint={t('board.breakdown.startHint')}
        error={errors.startsAt?.message}
        {...form.register('startsAt')}
      />
      <FormField
        label={t('board.breakdown.hours')}
        type="number"
        inputMode="numeric"
        min="1"
        error={errors.hours?.message}
        {...form.register('hours')}
      />
      {refusal && (
        <p role="alert" className="text-sm text-danger">
          {refusal}
        </p>
      )}
      <button type="submit" disabled={report.isPending} className={ui.primary}>
        {t(report.isPending ? 'common.saving' : 'board.breakdown.report')}
      </button>
    </form>
  );
}

function BreakdownOutcome({ result, onDone }: { result: BreakdownResult; onDone: () => void }) {
  const { t } = useTranslation();
  const { moved, backInQueue } = result;
  return (
    <div className="grid gap-6">
      <p role="status" className="text-sm">
        {t('board.breakdown.blocked', { machine: result.machine })}
        {moved.length + backInQueue.length === 0 && ` ${t('board.breakdown.none')}`}
      </p>
      {backInQueue.length > 0 && (
        <section className="grid gap-3">
          <div className="grid gap-1">
            <h3 className="font-bold text-danger">{t('board.breakdown.call')}</h3>
            <p className="text-sm text-muted">{t('board.breakdown.callHint')}</p>
          </div>
          <ul className="grid gap-2">
            {backInQueue.map((farmer) => (
              <li key={farmer.bookingId} className="flex items-center justify-between gap-3">
                <span className="font-semibold">{farmer.farmerName}</span>
                <a
                  href={`tel:${farmer.farmerPhone}`}
                  aria-label={t('board.breakdown.callFarmer', { name: farmer.farmerName })}
                  className={ui.secondary}
                >
                  <Phone className="size-4" aria-hidden />
                  {farmer.farmerPhone}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {moved.length > 0 && (
        <section className="grid gap-3">
          <div className="grid gap-1">
            <h3 className="font-bold">{t('board.breakdown.moved')}</h3>
            <p className="text-sm text-muted">{t('board.breakdown.movedHint')}</p>
          </div>
          <ul className="grid gap-2 text-sm">
            {moved.map((farmer) => (
              <li key={`${farmer.bookingId}-${farmer.toMachine}`} className="flex justify-between gap-3">
                <span className="font-semibold">{farmer.farmerName}</span>
                <span className="text-muted">
                  {t('board.breakdown.toMachine', { machine: farmer.toMachine })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <button type="button" className={ui.primary} onClick={onDone}>
        {t('common.close')}
      </button>
    </div>
  );
}
