// Money, area and date as the people here read them: ₹1,20,000, 3 acres, 20 Jun 2026. Numbers line up in tables.
import { useTranslation } from 'react-i18next';
import {
  formatAcres,
  formatDate,
  formatInstantDate,
  formatInstantDateTime,
  formatMoney,
} from '@dharti/shared';

/** An amount from the API, a decimal string such as "1204.50". */
export function MoneyText({ amount }: { amount: string }) {
  return <span className="tabular-nums">{formatMoney(amount)}</span>;
}

/** An area in acres from the API, shown with the translated unit. */
export function AreaText({ acres }: { acres: string }) {
  const { t } = useTranslation();
  return (
    <span className="tabular-nums">
      {t('format.acres', { count: Number(acres), value: formatAcres(acres) })}
    </span>
  );
}

/** A calendar date from the API, a text such as "2026-06-20". Never goes through a Date, so no zone can shift it. */
export function DateText({ date }: { date: string }) {
  return <span className="tabular-nums">{formatDate(date)}</span>;
}

/** A moment from the API (an ISO time with a zone), shown as the day it falls on in India. */
export function InstantDateText({ at }: { at: string }) {
  return <span className="tabular-nums">{formatInstantDate(at)}</span>;
}

/** A moment from the API shown with its clock time in India, for when the time of day matters. */
export function InstantDateTimeText({ at }: { at: string }) {
  return <span className="tabular-nums">{formatInstantDateTime(at)}</span>;
}
