// Adds a farmer: name, mobile number, village and the language to talk to them in.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserRoundPlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  LANGUAGE_CODES,
  farmerCreateSchema,
  type FarmerCreateInput,
  type LanguageCode,
  type VillageItem,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { PageHeader } from '../../../components/common/PageHeader';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { VillagePicker } from '../components/VillagePicker';
import { useCreateFarmer } from '../farmers.api';

/** What the form holds while it is filled in. The village id is read by the shared schema on submit. */
type FarmerFormValues = {
  fullName: string;
  phone: string;
  villageId: unknown;
  farmerGroupId?: unknown;
  preferredLanguage?: LanguageCode | undefined;
};

export function FarmerNewPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const createFarmer = useCreateFarmer();
  const [village, setVillage] = useState<VillageItem | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<FarmerFormValues, unknown, FarmerCreateInput>({
    resolver: zodResolver(farmerCreateSchema),
    defaultValues: { fullName: '', phone: '', villageId: '', preferredLanguage: 'hi' },
  });
  const { errors } = form.formState;

  useEffect(() => {
    document.title = `${t('farmers.new')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  async function submit(values: FarmerCreateInput) {
    setFormError(null);
    try {
      const farmer = await createFarmer.mutateAsync(values);
      navigate(`/farmers/${farmer.id}`);
    } catch (error: unknown) {
      if (!(error instanceof ApiError)) return setFormError(t('common.error'));
      const known = ['fullName', 'phone', 'villageId'] as const;
      known.forEach(
        (name) => error.fields[name] && form.setError(name, { type: 'server', message: error.fields[name] }),
      );
      if (!known.some((name) => error.fields[name])) setFormError(error.message);
    }
  }

  function chooseVillage(next: VillageItem | null) {
    setVillage(next);
    form.setValue('villageId', next ? next.id : '', { shouldValidate: form.formState.isSubmitted });
  }

  return (
    <section className="mx-auto max-w-xl">
      <PageHeader
        title={t('farmers.new')}
        icon={UserRoundPlus}
        backTo={{ to: '/farmers', label: t('farmers.title') }}
      />
      <form
        className="grid gap-5 rounded-card border border-line bg-surface shadow-card p-6"
        noValidate
        onSubmit={form.handleSubmit(submit)}
      >
        <FormField
          label={t('farmers.fullName')}
          autoComplete="name"
          error={errors.fullName?.message}
          {...form.register('fullName')}
        />
        <FormField
          label={t('farmers.phone')}
          type="tel"
          inputMode="numeric"
          maxLength={10}
          autoComplete="tel-national"
          error={errors.phone?.message}
          {...form.register('phone')}
        />
        <VillagePicker
          label={t('farmers.village')}
          value={village}
          onChange={chooseVillage}
          error={errors.villageId?.message}
          searchMap
        />
        <SelectField
          label={t('farmers.language')}
          options={LANGUAGE_CODES.map((value) => ({
            value,
            label: t(value === 'hi' ? 'common.hindi' : 'common.english'),
          }))}
          {...form.register('preferredLanguage')}
        />
        {formError && (
          <p role="alert" className="text-sm text-danger">
            {formError}
          </p>
        )}
        <button
          type="submit"
          disabled={createFarmer.isPending}
          className="min-h-12 rounded-xl bg-brand-600 shadow-button transition hover:bg-brand-700 px-5 font-medium text-white disabled:opacity-60"
        >
          {createFarmer.isPending ? t('common.saving') : t('farmers.save')}
        </button>
      </form>
    </section>
  );
}
