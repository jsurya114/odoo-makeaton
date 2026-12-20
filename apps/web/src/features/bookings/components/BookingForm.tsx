// New booking from the board: pick the farmer and field, the service and the slot. Without a start time the
// booking joins the waiting list. When no machine or operator is free at the time asked (409), the form says what
// is missing and offers the waiting list for the same booking, so the request is never lost.
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { useFarmer, useFarmerFields, useFarmers } from '../../farmers/farmers.api';
import { useCreateBooking, useServices } from '../bookings.api';

/** The farmer, and the request being answered, when the form is opened from the request inbox. */
export type BookingStart = { farmerId: number; requestId?: number };

type BookingFormProps = { date: string; from?: BookingStart | undefined; onDone: () => void };

/** A farmer that can be picked: from the search, or the caller a request was opened for. */
type FarmerChoice = { id: number; fullName: string; villageName: string; villageNameHi?: string | null };

export function BookingForm({ date, from, onDone }: BookingFormProps) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const create = useCreateBooking();
  const services = useServices();
  const [search, setSearch] = useState('');
  const [farmerId, setFarmerId] = useState(from ? String(from.farmerId) : '');
  const [chosen, setChosen] = useState<FarmerChoice | null>(null);
  const [fieldId, setFieldId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [preferredDate, setPreferredDate] = useState(date);
  const [start, setStart] = useState('');
  const [hours, setHours] = useState('3');
  const [quantity, setQuantity] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Why the slot was refused, while the office decides between another time and the waiting list.
  const [noResource, setNoResource] = useState<string | null>(null);

  const farmers = useFarmers({
    q: search.trim().length >= 2 ? search.trim() : undefined,
    sort: 'name',
    page: 1,
  });
  // Opened from a request, the caller is already picked until staff type another name.
  const caller = useFarmer(from?.farmerId ?? 0);
  const picked: FarmerChoice | null =
    chosen ?? (caller.data && farmerId === String(caller.data.id) ? caller.data : null);
  const fields = useFarmerFields(Number(farmerId) || 0, 1);
  const hindi = i18n.resolvedLanguage === 'hi';
  const farmerLabel = (farmer: FarmerChoice) =>
    `${farmer.fullName} · ${(hindi ? farmer.villageNameHi : null) ?? farmer.villageName}`;
  const searching = !farmerId && search.trim().length >= 2;
  // Matches only for what is typed now: while a new search loads, the old list is kept as placeholder data.
  const current = farmers.data !== undefined && !farmers.isPlaceholderData;
  const matches = searching && current ? farmers.data.items : [];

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
    send(true);
  }

  /** Books the slot when asked and one was typed; otherwise puts the booking on the waiting list. */
  function send(withSlot: boolean) {
    const found = validate();
    setErrors(found);
    setNoResource(null);
    if (Object.keys(found).length > 0) return;
    create.mutate(
      {
        farmerId: Number(farmerId),
        fieldId: Number(fieldId),
        serviceId: Number(serviceId),
        preferredDate,
        estimatedQuantity: Number(quantity),
        // Only the caller's own booking answers their request; staff may have picked someone else since.
        ...(from?.requestId && Number(farmerId) === from.farmerId ? { requestId: from.requestId } : {}),
        ...(withSlot && start
          ? { slot: { startsAt: `${preferredDate}T${start}:00+05:30`, hours: Number(hours) } }
          : {}),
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
          if (error instanceof ApiError && error.code === 'SLOT_NOT_FREE')
            return setNoResource(error.message);
          if (error instanceof ApiError && Object.keys(error.fields).length > 0) setErrors(error.fields);
          toast.show('error', error instanceof ApiError ? error.message : t('common.error'));
        },
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <div className="grid gap-4">
        <div className="grid gap-2">
          <FormField
            label={t('board.form.farmer')}
            type="search"
            autoComplete="off"
            value={picked ? farmerLabel(picked) : search}
            error={errors.farmerId ?? ''}
            hint={picked ? undefined : t('board.form.findFarmerHint')}
            onChange={(event) => {
              // Typing again drops the farmer picked before, and their field.
              setSearch(event.target.value);
              setChosen(null);
              setFarmerId('');
              setFieldId('');
            }}
          />
          {matches.length > 0 && (
            <ul className="grid max-h-60 overflow-y-auto rounded-xl border border-line bg-surface">
              {matches.map((farmer) => (
                <li key={farmer.id}>
                  <button
                    type="button"
                    className="min-h-11 w-full px-4 py-2 text-left text-sm hover:bg-brand-50"
                    onClick={() => {
                      setChosen(farmer);
                      setFarmerId(String(farmer.id));
                      setFieldId('');
                      setSearch('');
                    }}
                  >
                    {farmerLabel(farmer)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {searching && farmers.isError && (
            <p role="alert" className="text-sm text-danger">
              {t('common.error')}
            </p>
          )}
          {searching && !farmers.isError && !current && (
            <p role="status" className="text-sm text-muted">
              {t('common.loading')}
            </p>
          )}
          {searching && current && matches.length === 0 && (
            <p className="text-sm text-muted">{t('board.form.noFarmer')}</p>
          )}
        </div>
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
      {noResource && (
        <div role="alert" className="grid gap-3 rounded-xl border border-line bg-brand-50 p-4 text-sm">
          <p>
            {noResource}. {t('board.form.noResourceHelp')}
          </p>
          <button
            type="button"
            disabled={create.isPending}
            className={ui.secondary}
            onClick={() => send(false)}
          >
            {t('board.form.queueInstead')}
          </button>
        </div>
      )}
      <div className="sticky bottom-0 -mx-6 -mb-5 flex flex-wrap gap-2 border-t border-line bg-surface px-6 py-4">
        <button type="submit" disabled={create.isPending} className={`${ui.primary} flex-1`}>
          {create.isPending
            ? t('board.form.saving')
            : start
              ? t('board.form.book')
              : t('board.form.joinQueue')}
        </button>
        <button type="button" className={ui.secondary} onClick={onDone}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
