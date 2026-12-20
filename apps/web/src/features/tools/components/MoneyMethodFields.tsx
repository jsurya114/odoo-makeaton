// How money changed hands at the desk: cash, UPI or bank transfer, and the reference for anything but cash.
// Used for the deposit taken when a tool goes out and the refund given when it comes back.
import { useTranslation } from 'react-i18next';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { PAYMENT_METHODS, type PaymentMethod } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { SelectField } from '../../../components/common/SelectField';

type MoneyMethodFieldsProps = {
  label: string;
  method: PaymentMethod | undefined;
  methodField: UseFormRegisterReturn;
  referenceField: UseFormRegisterReturn;
  methodError?: string | undefined;
  referenceError?: string | undefined;
};

export function MoneyMethodFields(props: MoneyMethodFieldsProps) {
  const { t } = useTranslation();
  return (
    <>
      <SelectField
        label={props.label}
        error={props.methodError}
        options={PAYMENT_METHODS.map((value) => ({ value, label: t(`tools.methods.${value}`) }))}
        {...props.methodField}
      />
      {props.method && props.method !== 'cash' && (
        <FormField
          label={t('tools.reference')}
          autoComplete="off"
          error={props.referenceError}
          {...props.referenceField}
        />
      )}
    </>
  );
}
