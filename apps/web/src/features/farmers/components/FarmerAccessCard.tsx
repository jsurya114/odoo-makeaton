// The office gives a farmer a login for their portal, opens one they asked for, or sets a new PIN. The PIN is told to the
// farmer by phone or in person and is never shown again.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { MIN_FARMER_PIN_LENGTH, farmerAccessSchema, type FarmerAccessInput } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { InstantDateText } from '../../../components/common/FormattedValue';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useFarmerAccess, useGiveFarmerAccess } from '../farmers.api';

export function FarmerAccessCard({ farmerId }: { farmerId: number }) {
  const { t } = useTranslation();
  const toast = useToast();
  const access = useFarmerAccess(farmerId);
  const give = useGiveFarmerAccess(farmerId);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<FarmerAccessInput>({
    resolver: zodResolver(farmerAccessSchema),
    defaultValues: { pin: '' },
  });

  async function submit(values: FarmerAccessInput) {
    setFormError(null);
    try {
      await give.mutateAsync(values);
      form.reset();
      toast.show('success', t('portal.accessSaved'));
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, ['pin']))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <section aria-labelledby="access-title" className={`${ui.card} grid gap-4 p-6`}>
      <div className="grid gap-1">
        <h2 id="access-title" className="text-lg font-bold">
          {t('portal.access')}
        </h2>
        <p className="text-sm text-muted">
          {access.isPending && t('common.loading')}
          {access.isError && t('common.error')}
          {access.data &&
            (access.data.since ? (
              <>
                {t('portal.accessSince')} <InstantDateText at={access.data.since} />
              </>
            ) : (
              t(access.data.status === 'waiting' ? 'portal.waitingAccess' : 'portal.noAccess')
            ))}
        </p>
      </div>
      {access.data && (
        <form
          className="grid items-start gap-3 sm:grid-cols-[1fr_auto]"
          noValidate
          onSubmit={form.handleSubmit(submit)}
        >
          <FormField
            label={t(access.data.status === 'active' ? 'portal.newPin' : 'portal.pin')}
            type="password"
            autoComplete="new-password"
            hint={t('portal.pinHint', { count: MIN_FARMER_PIN_LENGTH })}
            error={form.formState.errors.pin?.message}
            {...form.register('pin')}
          />
          <button type="submit" disabled={give.isPending} className={`${ui.secondary} min-h-12 sm:mt-7`}>
            {t(access.data.status === 'active' ? 'portal.resetPin' : 'portal.giveAccess')}
          </button>
        </form>
      )}
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
    </section>
  );
}
