// Records an operator's leave. If they have jobs in that time the server names them, and the office can hand the jobs
// to other operators by ticking the box.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { idParamsSchema, indiaLocalToInstant, leaveSchema } from '@dharti/shared';
import { CheckboxField } from '../../../components/common/CheckboxField';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { checkInput } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useAddLeave, useOperators } from '../bookings.api';

const operatorSchema = z.object({ operatorId: idParamsSchema.shape.id });

export function LeaveForm({ date, onDone }: { date: string; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const operators = useOperators();
  const addLeave = useAddLeave();
  const [refusal, setRefusal] = useState<string | null>(null);
  const form = useForm({
    defaultValues: {
      operatorId: '',
      from: `${date}T00:00`,
      to: `${date}T23:59`,
      note: '',
      reassign: false,
    },
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit(async ({ operatorId, from, to, note, reassign }) => {
    setRefusal(null);
    const operator = checkInput(operatorSchema, { operatorId: operatorId || undefined }, form.setError);
    const leave = checkInput(
      leaveSchema,
      {
        from: indiaLocalToInstant(from),
        to: indiaLocalToInstant(to),
        note: note.trim() || undefined,
        reassign,
      },
      form.setError,
    );
    if (!operator || !leave) return;
    try {
      const { reassigned } = await addLeave.mutateAsync({ ...operator, ...leave });
      toast.show(
        'success',
        reassigned.length > 0
          ? t('board.leave.reassigned', { count: reassigned.length })
          : t('board.leave.saved'),
      );
      onDone();
    } catch (error: unknown) {
      setRefusal(error instanceof ApiError ? error.message : t('common.error'));
    }
  });

  return (
    <form className="grid gap-5" noValidate onSubmit={(event) => void submit(event)}>
      <SelectField
        label={t('board.leave.operator')}
        error={errors.operatorId?.message}
        options={[
          { value: '', label: t('board.form.choose') },
          ...(operators.data?.items ?? []).map((operator) => ({
            value: String(operator.id),
            label: operator.fullName,
          })),
        ]}
        {...form.register('operatorId')}
      />
      <FormField
        label={t('board.leave.from')}
        type="datetime-local"
        error={errors.from?.message}
        {...form.register('from')}
      />
      <FormField
        label={t('board.leave.to')}
        type="datetime-local"
        error={errors.to?.message}
        {...form.register('to')}
      />
      <FormField label={t('board.leave.note')} error={errors.note?.message} {...form.register('note')} />
      <Controller
        control={form.control}
        name="reassign"
        render={({ field }) => (
          <CheckboxField label={t('board.leave.reassign')} checked={field.value} onChange={field.onChange} />
        )}
      />
      {refusal && (
        <p role="alert" className="text-sm text-danger">
          {refusal}
        </p>
      )}
      <button type="submit" disabled={addLeave.isPending} className={ui.primary}>
        {t(addLeave.isPending ? 'common.saving' : 'board.leave.save')}
      </button>
    </form>
  );
}
