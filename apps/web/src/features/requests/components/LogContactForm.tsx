// Logs a call, missed call, voice note or walk-in by hand. A repeat from the same number joins its open request.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { LOGGABLE_CHANNELS, contactLogSchema, type ContactLogInput } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { useLogContact } from '../requests.api';

export function LogContactForm() {
  const { t } = useTranslation();
  const logContact = useLogContact();
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const form = useForm<ContactLogInput>({
    resolver: zodResolver(contactLogSchema),
    defaultValues: { channel: 'missed_call', callerPhone: '', note: '', calledAt: '' },
  });
  const { errors } = form.formState;
  // A missed call carries no note, so the box is hidden rather than taking text that would be thrown away.
  const isMissedCall = useWatch({ control: form.control, name: 'channel' }) === 'missed_call';

  async function submit(values: ContactLogInput) {
    setMessage(null);
    try {
      const logged = await logContact.mutateAsync(values);
      setMessage({ text: t(logged.merged ? 'requests.merged' : 'requests.logged'), failed: false });
      form.reset({ channel: values.channel, callerPhone: '', note: '', calledAt: '' });
    } catch (error: unknown) {
      if (error instanceof ApiError && error.fields.callerPhone)
        return form.setError('callerPhone', { type: 'server', message: error.fields.callerPhone });
      if (error instanceof ApiError && error.fields.calledAt)
        return form.setError('calledAt', { type: 'server', message: error.fields.calledAt });
      if (error instanceof ApiError && error.fields.phone)
        return form.setError('callerPhone', { type: 'server', message: error.fields.phone });
      setMessage({ text: error instanceof ApiError ? error.message : t('common.error'), failed: true });
    }
  }

  return (
    <form
      className="mb-6 grid items-start gap-4 rounded-card border border-line bg-surface shadow-card p-4 lg:grid-cols-[1fr_1fr_2fr_auto]"
      noValidate
      aria-label={t('requests.logTitle')}
      onSubmit={form.handleSubmit(submit)}
    >
      <SelectField
        label={t('requests.channel')}
        options={LOGGABLE_CHANNELS.map((value) => ({ value, label: t(`requests.channels.${value}`) }))}
        error={errors.channel?.message}
        {...form.register('channel')}
      />
      <FormField
        label={t('requests.phone')}
        type="tel"
        inputMode="numeric"
        maxLength={10}
        autoComplete="off"
        error={errors.callerPhone?.message}
        {...form.register('callerPhone')}
      />
      {isMissedCall ? (
        <FormField
          label={t('requests.callTime')}
          type="datetime-local"
          hint={t('requests.callTimeHint')}
          error={errors.calledAt?.message}
          {...form.register('calledAt')}
        />
      ) : (
        <FormField
          label={t('requests.note')}
          autoComplete="off"
          error={errors.note?.message}
          {...form.register('note')}
        />
      )}
      <button
        type="submit"
        disabled={logContact.isPending}
        className="min-h-12 rounded-xl bg-brand-600 lg:mt-7 lg:self-start shadow-button transition hover:bg-brand-700 px-5 font-medium text-white disabled:opacity-60"
      >
        {logContact.isPending ? t('common.saving') : t('requests.log')}
      </button>
      {message && (
        <p
          role={message.failed ? 'alert' : 'status'}
          className={`text-sm lg:col-span-4 ${message.failed ? 'text-danger' : 'text-brand-700'}`}
        >
          {message.text}
        </p>
      )}
    </form>
  );
}
