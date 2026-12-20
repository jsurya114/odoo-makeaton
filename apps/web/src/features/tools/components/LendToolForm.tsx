// Lends a free tool to a farmer until a day and time: the checklist as it leaves, what the hire and the deposit
// come to (quoted by the API), and how the farmer paid the deposit.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, useWatch } from 'react-hook-form';
import {
  toolCheckoutCreateSchema,
  type PaymentMethod,
  type ToolCheckInput,
  type ToolCheckoutCreateInput,
} from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { MoneyText } from '../../../components/common/FormattedValue';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useDebouncedValue } from '../../../lib/use-debounced-value';
import { useFarmers } from '../../farmers/farmers.api';
import { useAvailableTools, useLendTool, useToolQuote } from '../tools.api';
import { ChecklistFields, freshChecklist } from './ChecklistFields';
import { MoneyMethodFields } from './MoneyMethodFields';

const FIELDS = ['toolId', 'farmerId', 'dueBackAt', 'conditionOut', 'depositReference'] as const;
const MIN_SEARCH = 2;

/** What is picked in the form; the shared schema reads it into a ToolCheckoutCreateInput. */
type LendFormValues = {
  toolId: unknown;
  farmerId: unknown;
  dueBackAt: string;
  conditionOut: ToolCheckoutCreateInput['conditionOut'];
  inspection: ToolCheckInput[];
  depositMethod?: PaymentMethod;
  depositReference?: string;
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
    defaultValues: {
      toolId: '',
      farmerId: '',
      dueBackAt: '',
      conditionOut: 'good',
      inspection: freshChecklist(),
      depositMethod: 'cash',
      depositReference: '',
    },
  });
  const { errors } = form.formState;
  const [toolId, farmerId, dueBackAt, depositMethod] = useWatch({
    control: form.control,
    name: ['toolId', 'farmerId', 'dueBackAt', 'depositMethod'],
  });
  const quote = useToolQuote(Number(toolId) || 0, Number(farmerId) || 0, dueBackAt);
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
      <Controller
        control={form.control}
        name="inspection"
        render={({ field }) => (
          <ChecklistFields
            value={field.value}
            onChange={field.onChange}
            noteError={(index) => errors.inspection?.[index]?.note?.message}
          />
        )}
      />
      {quote.data && (
        <dl className="divide-y divide-line rounded-2xl bg-canvas px-4 text-sm">
          <div className="flex justify-between gap-4 py-3">
            <dt>
              {t('tools.hire', { count: quote.data.hireDays })}
              <span className="block text-xs text-muted">{t('tools.quote.hireLater')}</span>
            </dt>
            <dd>
              <MoneyText amount={quote.data.hireAmount} />
            </dd>
          </div>
          <div className="flex justify-between gap-4 py-3 text-base font-bold">
            <dt>
              {t('tools.quote.depositNow')}
              <span className="block text-xs font-normal text-muted">{t('tools.quote.depositBack')}</span>
            </dt>
            <dd>
              <MoneyText amount={quote.data.depositAmount} />
            </dd>
          </div>
        </dl>
      )}
      {quote.error && (
        <p role="alert" className="text-sm text-danger">
          {quote.error instanceof ApiError ? quote.error.message : t('common.error')}
        </p>
      )}
      {tool && Number(tool.depositAmount) > 0 && (
        <MoneyMethodFields
          label={t('tools.depositMethod')}
          method={depositMethod}
          methodField={form.register('depositMethod')}
          referenceField={form.register('depositReference')}
          methodError={errors.depositMethod?.message}
          referenceError={errors.depositReference?.message}
        />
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
