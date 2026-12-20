// The owner approves a staff or operator sign-up, or rejects it with a reason. The request has no password: the owner
// calls the number first, then sets the password here and gives it on that call (an operator also gets an hourly
// wage). Approving creates the login, so the owner sees who is asking before deciding.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  MIN_PARTNER_PASSWORD_LENGTH,
  signupApproveFormSchema,
  signupRejectSchema,
  type SignupApproveFormInput,
  type SignupRejectInput,
  type SignupRequestItem,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { SecretPair } from '../../../components/common/SecretPair';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useApproveSignup, useRejectSignup } from '../signups.api';

type Props = { item: SignupRequestItem; onSaved: () => void };

function Summary({ item }: { item: SignupRequestItem }) {
  const { t } = useTranslation();
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-canvas p-4 text-sm">
      <div>
        <dt className="text-muted">{t('signups.name')}</dt>
        <dd className="font-medium">{item.fullName}</dd>
      </div>
      <div>
        <dt className="text-muted">{t('auth.phone')}</dt>
        <dd className="font-medium tabular-nums">{item.phone}</dd>
      </div>
      <div className="col-span-2">
        <dt className="text-muted">{t('signups.asks')}</dt>
        <dd className="font-medium">{t(`signups.roles.${item.role}`)}</dd>
      </div>
    </dl>
  );
}

export function ApproveForm({ item, onSaved }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const approve = useApproveSignup(item.id);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<
    { password: string; confirm: string; hourlyWage?: unknown },
    unknown,
    SignupApproveFormInput
  >({
    resolver: zodResolver(signupApproveFormSchema),
    defaultValues: { password: '', confirm: '', hourlyWage: '' },
  });

  async function submit({ confirm: _confirm, ...values }: SignupApproveFormInput) {
    setFormError(null);
    try {
      await approve.mutateAsync(values);
      toast.show('success', t('signups.approved', { name: item.fullName }));
      onSaved();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, ['password', 'hourlyWage']))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <Summary item={item} />
      <p className="text-sm text-muted">{t(`signups.approveHelp.${item.role}`)}</p>
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <SecretPair
        label={t('signups.password')}
        confirmLabel={t('signups.confirmPassword')}
        hint={t('signups.passwordHint', { count: MIN_PARTNER_PASSWORD_LENGTH })}
        first={form.register('password')}
        second={form.register('confirm')}
        error={form.formState.errors.password?.message}
        confirmError={form.formState.errors.confirm?.message}
      />
      {item.role === 'operator' && (
        <FormField
          label={t('signups.hourlyWage')}
          hint={t('signups.hourlyWageHint')}
          type="number"
          min={0}
          step="0.01"
          inputMode="decimal"
          required
          error={form.formState.errors.hourlyWage?.message}
          {...form.register('hourlyWage')}
        />
      )}
      <button type="submit" disabled={approve.isPending} className={ui.primary}>
        {approve.isPending ? t('common.saving') : t('signups.approve')}
      </button>
    </form>
  );
}

export function RejectForm({ item, onSaved }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const reject = useRejectSignup(item.id);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<SignupRejectInput>({
    resolver: zodResolver(signupRejectSchema),
    defaultValues: { reason: '' },
  });

  async function submit(values: SignupRejectInput) {
    setFormError(null);
    try {
      await reject.mutateAsync(values);
      toast.show('success', t('signups.rejected'));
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
        label={t('signups.rejectReason')}
        hint={t('signups.rejectReasonHint')}
        autoComplete="off"
        error={form.formState.errors.reason?.message}
        {...form.register('reason')}
      />
      <button type="submit" disabled={reject.isPending} className={ui.secondary}>
        {reject.isPending ? t('common.saving') : t('signups.reject')}
      </button>
    </form>
  );
}
