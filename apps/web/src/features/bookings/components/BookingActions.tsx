// What the office can do with one booking: give it a slot or move it, move it up the waiting list, or cancel it.
// A refusal (a full slot, a job that has started) shows the server's own sentence inside the form that was sent.
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import {
  MAX_QUEUE_PRIORITY,
  bookingUpdateSchema,
  cancelSchema,
  indiaLocalToInstant,
  instantToIndiaLocal,
  queueJumpSchema,
  rescheduleSchema,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { checkInput } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useCancelBooking, useQueueJump, useReschedule, useUpdateBooking } from '../bookings.api';

export type BoardBooking = {
  id: number;
  farmerName: string;
  /** The service or village, under the name. */
  detail: string;
  /** When the work itself starts, without travel; null while the booking waits for a slot. */
  slot: { startsAt: string; hours: number } | null;
  preferredDate: string;
  priority: number;
  /** What the farmer asked for. Given where the details can be changed (a farmer's profile), not on the board. */
  details?: { crop: string | null; estimatedQuantity: string };
};
type ActionProps = { booking: BoardBooking; onDone: () => void };

const DEFAULT_START = '08:00';
const DEFAULT_HOURS = 3;

export function BookingActions({ booking, onDone }: ActionProps) {
  return (
    <div className="grid gap-8">
      {booking.detail && <p className="text-sm text-muted">{booking.detail}</p>}
      {booking.details && <DetailsForm booking={booking} details={booking.details} onDone={onDone} />}
      <SlotForm booking={booking} onDone={onDone} />
      {!booking.slot && booking.priority < MAX_QUEUE_PRIORITY && (
        <JumpForm booking={booking} onDone={onDone} />
      )}
      <CancelForm booking={booking} onDone={onDone} />
    </div>
  );
}

/** Runs one action: says it worked and closes the panel, or keeps the server's sentence to show in the form. */
function useAction(onDone: () => void) {
  const { t } = useTranslation();
  const toast = useToast();
  const [refusal, setRefusal] = useState<string | null>(null);
  async function run(send: () => Promise<string>) {
    setRefusal(null);
    try {
      toast.show('success', await send());
      onDone();
    } catch (error: unknown) {
      setRefusal(error instanceof ApiError ? error.message : t('common.error'));
    }
  }
  return { refusal, run };
}

type SectionProps = {
  title: string;
  hint?: string;
  refusal: string | null;
  onSubmit: () => void;
  children: ReactNode;
};

function ActionSection({ title, hint, refusal, onSubmit, children }: SectionProps) {
  return (
    <form
      noValidate
      className="grid gap-4 border-t border-line pt-6 first-of-type:border-t-0 first-of-type:pt-0"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="grid gap-1">
        <h3 className="font-bold">{title}</h3>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
      {refusal && (
        <p role="alert" className="text-sm text-danger">
          {refusal}
        </p>
      )}
    </form>
  );
}

const CROPS = ['soybean', 'wheat', 'other'] as const;

function DetailsForm({
  booking,
  details,
  onDone,
}: ActionProps & { details: NonNullable<BoardBooking['details']> }) {
  const { t } = useTranslation();
  const update = useUpdateBooking(booking.id);
  const { refusal, run } = useAction(onDone);
  const form = useForm({
    defaultValues: {
      preferredDate: booking.preferredDate,
      crop: details.crop ?? '',
      estimatedQuantity: details.estimatedQuantity,
    },
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit(async ({ preferredDate, crop, estimatedQuantity }) => {
    // Only what changed is sent, so the record of the change names only what the office really edited.
    const changes = {
      ...(preferredDate !== booking.preferredDate ? { preferredDate } : {}),
      ...(crop && crop !== details.crop ? { crop } : {}),
      ...(Number(estimatedQuantity) !== Number(details.estimatedQuantity)
        ? { estimatedQuantity: Number(estimatedQuantity) }
        : {}),
    };
    if (Object.keys(changes).length === 0)
      return form.setError('preferredDate', { type: 'validate', message: t('board.actions.nothingChanged') });
    const input = checkInput(bookingUpdateSchema, changes, form.setError);
    if (!input) return;
    await run(async () => {
      await update.mutateAsync(input);
      return t('board.actions.detailsSaved');
    });
  });

  return (
    <ActionSection title={t('board.actions.detailsTitle')} refusal={refusal} onSubmit={() => void submit()}>
      <FormField
        label={t('board.form.date')}
        type="date"
        disabled={booking.slot !== null}
        hint={booking.slot ? t('board.actions.dateHasSlot') : undefined}
        error={errors.preferredDate?.message}
        {...form.register('preferredDate')}
      />
      <SelectField
        label={t('board.actions.crop')}
        options={[
          { value: '', label: t('board.actions.cropKeep') },
          ...CROPS.map((value) => ({ value, label: t(`board.actions.crops.${value}`) })),
        ]}
        {...form.register('crop')}
      />
      <FormField
        label={t('board.form.quantity')}
        type="number"
        inputMode="decimal"
        min="0.5"
        step="0.5"
        error={errors.estimatedQuantity?.message}
        {...form.register('estimatedQuantity')}
      />
      <button type="submit" disabled={update.isPending} className={ui.secondary}>
        {t(update.isPending ? 'common.saving' : 'board.actions.saveDetails')}
      </button>
    </ActionSection>
  );
}

function SlotForm({ booking, onDone }: ActionProps) {
  const { t } = useTranslation();
  const reschedule = useReschedule(booking.id);
  const { refusal, run } = useAction(onDone);
  const form = useForm({
    defaultValues: {
      startsAt: booking.slot
        ? instantToIndiaLocal(booking.slot.startsAt)
        : `${booking.preferredDate}T${DEFAULT_START}`,
      hours: String(booking.slot?.hours ?? DEFAULT_HOURS),
      reason: '',
    },
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit(async ({ startsAt, hours, reason }) => {
    const slot = { startsAt: indiaLocalToInstant(startsAt), hours };
    const input = checkInput(rescheduleSchema, { slot, reason: reason.trim() || undefined }, form.setError);
    if (!input) return;
    await run(async () => {
      await reschedule.mutateAsync(input);
      return t(booking.slot ? 'board.actions.moved' : 'board.actions.placed');
    });
  });

  return (
    <ActionSection
      title={t(booking.slot ? 'board.actions.moveTitle' : 'board.actions.slotTitle')}
      refusal={refusal}
      onSubmit={() => void submit()}
    >
      <FormField
        label={t('board.actions.start')}
        type="datetime-local"
        error={errors.startsAt?.message}
        {...form.register('startsAt')}
      />
      <FormField
        label={t('board.form.hours')}
        type="number"
        inputMode="decimal"
        min="0.5"
        max="12"
        step="0.5"
        error={errors.hours?.message}
        {...form.register('hours')}
      />
      {booking.slot && (
        <FormField
          id="move-reason"
          label={t('board.actions.reasonOptional')}
          error={errors.reason?.message}
          {...form.register('reason')}
        />
      )}
      <button type="submit" disabled={reschedule.isPending} className={ui.primary}>
        {t(
          reschedule.isPending
            ? 'common.saving'
            : booking.slot
              ? 'board.actions.move'
              : 'board.actions.giveSlot',
        )}
      </button>
    </ActionSection>
  );
}

function JumpForm({ booking, onDone }: ActionProps) {
  const { t } = useTranslation();
  const jump = useQueueJump(booking.id);
  const { refusal, run } = useAction(onDone);
  const lowest = booking.priority + 1;
  const form = useForm({ defaultValues: { priority: String(lowest), reason: '' } });

  const submit = form.handleSubmit(async ({ priority, reason }) => {
    const input = checkInput(queueJumpSchema, { priority: Number(priority), reason }, form.setError);
    if (!input) return;
    await run(async () => {
      const { toPosition } = await jump.mutateAsync(input);
      return t('board.actions.jumped', { position: toPosition });
    });
  });

  return (
    <ActionSection
      title={t('board.actions.jumpTitle')}
      hint={t('board.actions.priorityHint')}
      refusal={refusal}
      onSubmit={() => void submit()}
    >
      <SelectField
        label={t('board.actions.priority')}
        options={Array.from({ length: MAX_QUEUE_PRIORITY - booking.priority }, (_, index) => {
          const value = String(lowest + index);
          return { value, label: value };
        })}
        {...form.register('priority')}
      />
      <FormField
        id="jump-reason"
        label={t('board.actions.reason')}
        error={form.formState.errors.reason?.message}
        {...form.register('reason')}
      />
      <button type="submit" disabled={jump.isPending} className={ui.secondary}>
        {t(jump.isPending ? 'common.saving' : 'board.actions.jump')}
      </button>
    </ActionSection>
  );
}

function CancelForm({ booking, onDone }: ActionProps) {
  const { t } = useTranslation();
  const cancel = useCancelBooking(booking.id);
  const { refusal, run } = useAction(onDone);
  const form = useForm({ defaultValues: { reason: '' } });

  const submit = form.handleSubmit(async (values) => {
    const input = checkInput(cancelSchema, values, form.setError);
    if (!input) return;
    await run(async () => {
      await cancel.mutateAsync(input);
      return t('board.actions.cancelled');
    });
  });

  return (
    <ActionSection
      title={t('board.actions.cancelTitle')}
      hint={t('board.actions.cancelHint')}
      refusal={refusal}
      onSubmit={() => void submit()}
    >
      <FormField
        id="cancel-reason"
        label={t('board.actions.reason')}
        error={form.formState.errors.reason?.message}
        {...form.register('reason')}
      />
      <button type="submit" disabled={cancel.isPending} className={`${ui.secondary} text-danger`}>
        {t(cancel.isPending ? 'common.saving' : 'board.actions.cancel')}
      </button>
    </ActionSection>
  );
}
