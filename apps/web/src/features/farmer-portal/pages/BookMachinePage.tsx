// The farmer asks for a machine: which work, which field, which day and how much. The booking joins the fair queue
// and the office gives it a time, so there is no slot to choose here.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { Tractor } from 'lucide-react';
import { portalBookingSchema, type PortalBookingInput } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { PageHeader } from '../../../components/common/PageHeader';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { localizedName } from '../../../lib/localized';
import { todayInIndia } from '../../../lib/today';
import { ui } from '../../../lib/ui';
import { useServices } from '../../bookings/bookings.api';
import { WHOLE_LIST, useFarmerFields } from '../../farmers/farmers.api';
import { useBookMachine } from '../portal.api';

/** What the form holds while it is filled in; the shared schema turns it into ids and numbers. */
type BookingValues = {
  serviceId: unknown;
  fieldId: unknown;
  preferredDate: string;
  estimatedQuantity: number;
};
const FIELDS = ['serviceId', 'fieldId', 'preferredDate', 'estimatedQuantity'] as const;

export function BookMachinePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const services = useServices();
  const fields = useFarmerFields('me', 1, WHOLE_LIST);
  const book = useBookMachine();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<BookingValues, unknown, PortalBookingInput>({
    resolver: zodResolver(portalBookingSchema),
    defaultValues: { serviceId: '', fieldId: '', preferredDate: todayInIndia() },
  });
  const { errors } = form.formState;
  // Take-home tools are handed over at the tools desk, so only work done by a machine and operator is listed.
  const choices = (services.data?.items ?? []).filter((service) => service.needsOperator);
  const serviceId = useWatch({ control: form.control, name: 'serviceId' });
  const unit = choices.find((service) => String(service.id) === String(serviceId))?.billingUnit;

  useEffect(() => {
    document.title = `${t('portal.book')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  async function submit(values: PortalBookingInput) {
    setFormError(null);
    try {
      const booking = await book.mutateAsync(values);
      toast.show('success', t('portal.booked', { position: booking.queuePosition ?? 1 }));
      navigate(`/my/bookings/${booking.id}`, { replace: true });
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <section className="mx-auto max-w-xl">
      <PageHeader
        title={t('portal.book')}
        description={t('portal.bookHint')}
        icon={Tractor}
        backTo={{ to: '/my', label: t('navigation.myBookings') }}
      />
      {(services.isError || fields.isError) && (
        <p role="alert" className="mb-4 text-sm text-danger">
          {t('common.error')}
        </p>
      )}
      {fields.data?.total === 0 ? (
        <div className={`${ui.card} grid justify-items-start gap-4 p-6`}>
          <p className="text-sm text-muted">{t('portal.needField')}</p>
          <Link to="/my/fields" className={ui.primary}>
            {t('fields.add')}
          </Link>
        </div>
      ) : (
        <form className={`${ui.card} grid gap-5 p-6`} noValidate onSubmit={form.handleSubmit(submit)}>
          <SelectField
            label={t('board.form.service')}
            error={errors.serviceId?.message}
            options={[
              { value: '', label: t('board.form.choose') },
              ...choices.map((service) => ({
                value: String(service.id),
                label: localizedName(service.name, service.nameHi, i18n.resolvedLanguage),
              })),
            ]}
            {...form.register('serviceId')}
          />
          <SelectField
            label={t('board.form.field')}
            error={errors.fieldId?.message}
            options={[
              { value: '', label: t('board.form.choose') },
              ...(fields.data?.items ?? []).map((field) => ({
                value: String(field.id),
                label: `${field.label} · ${t('jobs.acres', { acres: field.areaAcres })}`,
              })),
            ]}
            {...form.register('fieldId')}
          />
          <FormField
            label={t('portal.day')}
            type="date"
            min={todayInIndia()}
            error={errors.preferredDate?.message}
            {...form.register('preferredDate')}
          />
          <FormField
            label={t(unit === 'acre' ? 'portal.quantityAcres' : 'portal.quantityHours')}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.5"
            error={errors.estimatedQuantity?.message}
            {...form.register('estimatedQuantity', { valueAsNumber: true })}
          />
          {formError && (
            <p role="alert" className="text-sm text-danger">
              {formError}
            </p>
          )}
          <button type="submit" disabled={book.isPending} className={`${ui.primary} min-h-12 text-base`}>
            {t(book.isPending ? 'common.saving' : 'portal.joinQueue')}
          </button>
        </form>
      )}
    </section>
  );
}
