// The office corrects a farmer's name, mobile number, village or language. A farmer who can sign in keeps their login:
// the name and number there follow, and a new number ends the sessions open under the old one.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGUAGE_CODES, farmerUpdateSchema, type FarmerProfile, type VillageItem } from '@dharti/shared';
import { useForm } from 'react-hook-form';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { checkInput, showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useUpdateFarmer } from '../farmers.api';
import { VillagePicker } from './VillagePicker';

type Values = { fullName: string; phone: string; preferredLanguage: string };

export function FarmerEditForm({ profile, onDone }: { profile: FarmerProfile; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const update = useUpdateFarmer(profile.id);
  const [village, setVillage] = useState<Pick<VillageItem, 'id' | 'name' | 'nameHi'>>({
    id: profile.villageId,
    name: profile.villageName,
    nameHi: profile.villageNameHi,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values>({
    defaultValues: {
      fullName: profile.fullName,
      phone: profile.phone,
      preferredLanguage: profile.preferredLanguage,
    },
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    setFormError(null);
    // Only what changed is sent, so the record of the change names only what the office really edited.
    const changes = {
      ...(values.fullName.trim() !== profile.fullName ? { fullName: values.fullName } : {}),
      ...(values.phone !== profile.phone ? { phone: values.phone } : {}),
      ...(village.id !== profile.villageId ? { villageId: village.id } : {}),
      ...(values.preferredLanguage !== profile.preferredLanguage
        ? { preferredLanguage: values.preferredLanguage }
        : {}),
    };
    if (Object.keys(changes).length === 0) return setFormError(t('farmers.nothingChanged'));
    const input = checkInput(farmerUpdateSchema, changes, form.setError);
    if (!input) return;
    try {
      await update.mutateAsync(input);
      toast.show('success', t('farmers.updated'));
      onDone();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, ['fullName', 'phone']))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  });

  return (
    <form className="grid gap-5" noValidate onSubmit={(event) => void submit(event)}>
      <FormField
        label={t('farmers.fullName')}
        autoComplete="off"
        error={errors.fullName?.message}
        {...form.register('fullName')}
      />
      <FormField
        label={t('farmers.phone')}
        type="tel"
        inputMode="numeric"
        maxLength={10}
        autoComplete="off"
        hint={t('farmers.phoneEditHint')}
        error={errors.phone?.message}
        {...form.register('phone')}
      />
      <VillagePicker
        label={t('farmers.village')}
        value={village}
        onChange={(next) => next && setVillage(next)}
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
      <button type="submit" disabled={update.isPending} className={ui.primary}>
        {t(update.isPending ? 'common.saving' : 'farmers.saveChanges')}
      </button>
    </form>
  );
}
