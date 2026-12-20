// Lends a free tool to a farmer until a day and time, with its condition as it leaves.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { toolCheckoutCreateSchema, type ToolCheckoutCreateInput } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { MoneyText } from '../../../components/common/FormattedValue';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useDebouncedValue } from '../../../lib/use-debounced-value';
import { useFarmers } from '../../farmers/farmers.api';
import { useAvailableTools, useLendTool } from '../tools.api';

const FIELDS = ['toolId', 'farmerId', 'dueBackAt', 'conditionOut'] as const;
const MIN_SEARCH = 2;

/** What is picked in the form; the shared schema reads it into a ToolCheckoutCreateInput. */
type LendFormValues = {
  toolId: unknown;
  farmerId: unknown;
  dueBackAt: string;
  conditionOut: ToolCheckoutCreateInput['conditionOut'];
};

export function LendToolForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const lend = useLendTool();
  const [toolText, setToolText] = useState('');
  const [farmerText, setFarmerText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const toolSearch = useDebouncedValue(toolText.trim());
  const farmerSearch = useDebouncedValue(farmerText.trim());
  const tools = useAvailableTools(toolSearch.length >= MIN_SEARCH ? toolSearch : '');
  const farmers = useFarmers({
    q: farmerSearch.length >= MIN_SEARCH ? farmerSearch : undefined,
    sort: 'name',
    page: 1,
  });
  const form = useForm<LendFormValues, unknown, ToolCheckoutCreateInput>({
    resolver: zodResolver(toolCheckoutCreateSchema),
    defaultValues: { toolId: '', farmerId: '', dueBackAt: '', conditionOut: 'good' },
  });
  const { errors } = form.formState;
  const toolId = useWatch({ control: form.control, name: 'toolId' });
  const freeTools = tools.data?.items ?? [];
  const tool = freeTools.find((option) => String(option.id) === String(toolId));

  async function submit(values: ToolCheckoutCreateInput) {
    setFormError(null);
    try {
      const saved = await lend.mutateAsync(values);
      toast.show(
        'success',
        t('tools.lent', {
          code: saved.toolCode,
          deposit: Number(saved.depositAmount).toLocaleString('en-IN'),
        }),
      );
      onDone();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, FIELDS))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <FormField
        label={t('tools.findTool')}
        type="search"
        value={toolText}
        hint={t('tools.findToolHint')}
        onChange={(event) => {
          setToolText(event.target.value);
          form.setValue('toolId', '');
        }}
      />
      <SelectField
        label={t('tools.tool')}
        error={errors.toolId?.message}
        options={[
          { value: '', label: t(tools.data && freeTools.length === 0 ? 'tools.noneFree' : 'tools.choose') },
          ...freeTools.map((option) => ({
            value: String(option.id),
            label: `${option.code} · ${t(`tools.kinds.${option.kind}`, { defaultValue: option.kind })}`,
          })),
        ]}
        {...form.register('toolId')}
      />
      <FormField
        label={t('tools.findFarmer')}
        type="search"
        value={farmerText}
        hint={t('tools.findFarmerHint')}
        onChange={(event) => {
          setFarmerText(event.target.value);
          form.setValue('farmerId', '');
        }}
      />
      <SelectField
        label={t('tools.farmer')}
        error={errors.farmerId?.message}
        options={[
          { value: '', label: t('tools.choose') },
          ...(farmers.data?.items ?? []).map((farmer) => ({
            value: String(farmer.id),
            label: `${farmer.fullName} · ${farmer.villageName}`,
          })),
        ]}
        {...form.register('farmerId')}
      />
      <FormField
        label={t('tools.dueAt')}
        type="datetime-local"
        error={errors.dueBackAt?.message}
        // The office is in India, so the time typed here is Indian time whatever the computer is set to.
        {...form.register('dueBackAt', {
          setValueAs: (typed: string) => (typed ? `${typed.slice(0, 16)}:00+05:30` : ''),
        })}
      />
      <SelectField
        label={t('tools.conditionOut')}
        error={errors.conditionOut?.message}
        options={(['good', 'worn'] as const).map((value) => ({
          value,
          label: t(`tools.conditions.${value}`),
        }))}
        {...form.register('conditionOut')}
      />
      {tool && (
        <p className="flex justify-between gap-4 rounded-2xl bg-canvas p-4 text-sm font-semibold">
          {t('tools.depositNote')}
          <MoneyText amount={tool.depositAmount} />
        </p>
      )}
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <button type="submit" disabled={lend.isPending} className={ui.primary}>
        {t(lend.isPending ? 'common.saving' : 'tools.lend')}
      </button>
    </form>
  );
}
