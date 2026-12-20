// The settlement slip for a tool that came back: hire, late days, damage, the deposit and what reaches the khata,
// how the deposit was paid and the refund handed back, and the checklist both ways.
// Every amount comes from the API; nothing is worked out here.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { TOOL_CHECK_ITEMS, type ToolCheckoutItem } from '@dharti/shared';
import { MoneyText } from '../../../components/common/FormattedValue';

export function SettlementSlip({ checkout }: { checkout: ToolCheckoutItem }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted">
        {checkout.toolCode} · {checkout.farmerName}
      </p>
      <dl className="divide-y divide-line rounded-2xl bg-canvas px-4 text-sm">
        <Row label={t('tools.late', { count: checkout.lateDays })} amount={checkout.lateFee} />
        <Row label={t('tools.damage')} note={checkout.damageNote} amount={checkout.damageCharge} />
        <Row
          label={t('tools.deposit')}
          note={
            checkout.depositMethod &&
            t('tools.paidBy', { method: t(`tools.methods.${checkout.depositMethod}`) })
          }
          amount={checkout.depositAmount}
        />
        <Row
          label={t('tools.refund')}
          note={
            checkout.refundMethod &&
            [t(`tools.methods.${checkout.refundMethod}`), checkout.refundReference]
              .filter(Boolean)
              .join(' · ')
          }
          amount={checkout.depositRefunded ?? checkout.refundDue}
          strong
        />
      </dl>
      {checkout.inspection.length > 0 && <ChecklistSummary checkout={checkout} />}
      <div className="rounded-2xl border border-line px-4 pt-3">
        {/* A tool that came back before returns were billed has amounts, but no bill in the khata. */}
        <h3 className="text-sm font-semibold">
          {t(checkout.invoiceId === null ? 'tools.notBilled' : 'tools.addedToKhata')}
        </h3>
        <dl className="divide-y divide-line text-sm">
          <Row label={t('tools.hire', { count: checkout.hireDays })} amount={checkout.hireAmount} />
          <Row label={t('tools.shortfall')} amount={checkout.shortfallToKhata} />
        </dl>
      </div>
      {checkout.invoiceNo && (
        <p className="text-sm text-muted">{t('tools.bill', { number: checkout.invoiceNo })}</p>
      )}
    </div>
  );
}

/** Each item as it went out and as it came back, with any problem written down. */
function ChecklistSummary({ checkout }: { checkout: ToolCheckoutItem }) {
  const { t } = useTranslation();
  const seen = (stage: 'out' | 'in', item: string) =>
    checkout.inspection.find((check) => check.stage === stage && check.item === item);
  const mark = (check: ToolCheckoutItem['inspection'][number] | undefined) =>
    !check ? '–' : check.isOk ? t('tools.checklist.ok') : (check.note ?? t('tools.checklist.problem'));
  return (
    <div className="rounded-2xl border border-line px-4 pt-3">
      <h3 className="text-sm font-semibold">{t('tools.checklist.title')}</h3>
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th className="py-2 font-medium">{t('tools.checklist.item')}</th>
            <th className="py-2 font-medium">{t('tools.checklist.whenLent')}</th>
            <th className="py-2 font-medium">{t('tools.checklist.whenBack')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {TOOL_CHECK_ITEMS.map((item) => {
            const back = seen('in', item);
            return (
              <tr key={item}>
                <th scope="row" className="py-2 font-medium">
                  {t(`tools.checklist.items.${item}`)}
                </th>
                <td className="py-2">{mark(seen('out', item))}</td>
                <td className={`py-2 ${back && !back.isOk ? 'font-medium text-danger' : ''}`}>
                  {mark(back)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type RowProps = { label: ReactNode; amount: string; note?: string | null; strong?: boolean };

function Row({ label, amount, note, strong = false }: RowProps) {
  return (
    <div className={`flex justify-between gap-4 py-3 ${strong ? 'text-base font-bold' : ''}`}>
      <dt>
        {label}
        {note && <span className="block text-xs text-muted">{note}</span>}
      </dt>
      <dd className="shrink-0">
        <MoneyText amount={amount} />
      </dd>
    </div>
  );
}
