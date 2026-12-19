// New booking from the board: pick the farmer and field, the service and the slot. Without a start time the
// request joins the waiting list. A refused slot (409) comes back as a toast with the server's own sentence.
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { useFarmerFields, useFarmers } from '../../farmers/farmers.api';
import { useCreateBooking, useServices } from '../bookings.api';

export function BookingForm({ date, onDone }: { date: string; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const create = useCreateBooking();
  const services = useServices();
  const [search, setSearch] = useState('');
  const [farmerId, setFarmerId] = useState('');
  const [fieldId, setFieldId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [preferredDate, setPreferredDate] = useState(date);
  const [start, setStart] = useState('');
  const [hours, setHours] = useState('3');
  const [quantity, setQuantity] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const farmers = useFarmers({
    q: search.trim().length >= 2 ? search.trim() : undefined,
    sort: 'name',
    page: 1,
  });
  const fields = useFarmerFields(Number(farmerId) || 0, 1);
  const hindi = i18n.resolvedLanguage === 'hi';

  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    if (!farmerId) found.farmerId = t('board.form.chooseFarmer');
    if (!fieldId) found.fieldId = t('board.form.chooseField');
    if (!serviceId) found.serviceId = t('board.form.chooseService');
    if (!(Number(quantity) > 0)) found.estimatedQuantity = t('board.form.quantityError');
    if (start && !(Number(hours) > 0 && Number(hours) <= 12)) found.hours = t('board.form.hoursError');
    return found;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    create.mutate(
      {
        farmerId: Number(farmerId),
        fieldId: Number(fieldId),
        serviceId: Number(serviceId),
        preferredDate,
        estimatedQuantity: Number(quantity),
        ...(start ? { slot: { startsAt: `${preferredDate}T${start}:00+05:30`, hours: Number(hours) } } : {}),
      },
      {
        onSuccess: (booking) => {
          toast.show(
            'success',
            booking.status === 'queued'
              ? t('board.form.queued', { position: booking.queuePosition ?? 1 })
              : t('board.form.booked'),
          );
          onDone();
        },
        onError: (error) => {
          if (error instanceof ApiError && Object.keys(error.fields).length > 0) setErrors(error.fields);
          toast.show('error', error instanceof ApiError ? error.message : t('common.error'));
        },
      },
    );
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="grid gap-4 rounded-card border border-line bg-surface p-4 sm:p-6"
    >
      <h2 className="text-lg font-semibold">{t('board.form.title')}</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField
          label={t('board.form.findFarmer')}
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setFarmerId('');
            setFieldId('');
          }}
          hint={t('board.form.findFarmerHint')}
        />
        <SelectField
          label={t('board.form.farmer')}
          value={farmerId}
          error={errors.farmerId ?? ''}
          onChange={(event) => {
            setFarmerId(event.target.value);
            setFieldId('');
          }}
          options={[
            { value: '', label: t('board.form.choose') },
            ...(farmers.data?.items ?? []).map((farmer) => ({
              value: String(farmer.id),
              label: `${farmer.fullName} · ${(hindi ? farmer.villageNameHi : null) ?? farmer.villageName}`,
            })),
          ]}
        />
        <SelectField
          label={t('board.form.field')}
          value={fieldId}
          error={errors.fieldId ?? ''}
          disabled={!farmerId}
          onChange={(event) => setFieldId(event.target.value)}
          options={[
            { value: '', label: t('board.form.choose') },
            ...(fields.data?.items ?? []).map((field) => ({
              value: String(field.id),
              label: `${field.label} · ${field.areaAcres} ${t('board.form.acres')}`,
            })),
          ]}
        />
        <SelectField
          label={t('board.form.service')}
          value={serviceId}
          error={errors.serviceId ?? ''}
          onChange={(event) => setServiceId(event.target.value)}
          options={[
            { value: '', label: t('board.form.choose') },
            ...(services.data?.items ?? []).map((service) => ({
              value: String(service.id),
              label: hindi ? service.nameHi : service.name,
            })),
          ]}
        />
        <FormField
          label={t('board.form.date')}
          type="date"
          value={preferredDate}
          onChange={(event) => setPreferredDate(event.target.value)}
        />
        <FormField
          label={t('board.form.quantity')}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.5"
          value={quantity}
          error={errors.estimatedQuantity ?? ''}
          onChange={(event) => setQuantity(event.target.value)}
        />
        <FormField
          label={t('board.form.start')}
          type="time"
          value={start}
          hint={t('board.form.startHint')}
          onChange={(event) => setStart(event.target.value)}
        />
        <FormField
          label={t('board.form.hours')}
          type="number"
          inputMode="decimal"
          min="0.5"
          max="12"
          step="0.5"
          value={hours}
          disabled={!start}
          error={errors.hours ?? errors['slot.hours'] ?? ''}
          onChange={(event) => setHours(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={create.isPending}
          className="min-h-11 rounded-lg bg-brand-600 px-5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {create.isPending
            ? t('board.form.saving')
            : start
              ? t('board.form.book')
              : t('board.form.joinQueue')}
        </button>
        <button
          type="button"
          className="min-h-11 rounded-lg border border-line px-5 text-sm"
          onClick={onDone}
        >
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
