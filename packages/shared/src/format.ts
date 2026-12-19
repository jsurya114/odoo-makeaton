// Area conversion. Fields are stored in acres because a bigha differs by
// district; the district's acres_per_bigha comes from the database.
// Decimal strings are converted with integer arithmetic, never JavaScript floats.

import type { AreaUnit } from './enums.ts';

const AREA_DECIMALS = 2;
const FACTOR_DECIMALS = 4;

/** Parses a non-negative decimal into an integer scaled by 10^decimals ("12.5", 2 → 1250n). */
function toScaledInteger(value: string | number, decimals: number): bigint {
  const text = String(value).trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) {
    throw new RangeError(`"${text}" is not a positive decimal number`);
  }
  const [, whole = '0', fraction = ''] = match;
  if (fraction.length > decimals) {
    throw new RangeError(`"${text}" has more than ${decimals} decimal places`);
  }
  return BigInt(whole + fraction.padEnd(decimals, '0'));
}

/** Formats an integer scaled by 10^2 as a decimal string (300n → "3.00"). */
function fromHundredths(hundredths: bigint): string {
  const whole = hundredths / 100n;
  const fraction = (hundredths % 100n).toString().padStart(AREA_DECIMALS, '0');
  return `${whole}.${fraction}`;
}

/**
 * Converts the area a farmer gave into acres, rounded half up to 2 decimals.
 * toAcres('12', 'bigha', '0.2500') → '3.00'
 */
export function toAcres(
  enteredArea: string | number,
  enteredUnit: AreaUnit,
  acresPerBigha?: string | number,
): string {
  const areaHundredths = toScaledInteger(enteredArea, AREA_DECIMALS);
  if (enteredUnit === 'acre') {
    return fromHundredths(areaHundredths);
  }
  if (acresPerBigha === undefined) {
    throw new RangeError('acresPerBigha is required to convert bigha to acres');
  }
  const factor = toScaledInteger(acresPerBigha, FACTOR_DECIMALS);
  // area (×10^2) × factor (×10^4) gives acres ×10^6; round half up back to ×10^2.
  const acresHundredths = (areaHundredths * factor + 5_000n) / 10_000n;
  if (areaHundredths > 0n && acresHundredths === 0n) {
    throw new RangeError('The area is smaller than 0.01 acre');
  }
  return fromHundredths(acresHundredths);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Groups digits the Indian way: the last three, then pairs ("1234567" becomes "12,34,567"). */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ',');
  return `${rest},${digits.slice(-3)}`;
}

/**
 * Formats a decimal string from the API as rupees: "120000.00" becomes "₹1,20,000" and "1204.50" becomes
 * "₹1,204.50". It works on the text, never on a float, so no paise are lost. Paise show only when not zero.
 */
export function formatMoney(amount: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!match) return amount;
  const [, sign = '', whole = '0', fraction = ''] = match;
  const paise = fraction.padEnd(2, '0').slice(0, 2);
  const grouped = groupIndian(whole.replace(/^0+(?=\d)/, ''));
  return `${sign}₹${grouped}${paise === '00' ? '' : `.${paise}`}`;
}

/** Trims an area in acres from the API for display: "3.00" becomes "3" and "2.50" becomes "2.5". */
export function formatAcres(acres: string): string {
  return /^\d+\.\d+$/.test(acres) ? acres.replace(/\.?0+$/, '') : acres;
}

/** Formats a calendar date from the API as "20 Jun 2026", reading the text so no time zone can shift the day. */
export function formatDate(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  return match && month ? `${Number(match[3])} ${month} ${match[1]}` : date;
}

/**
 * Formats a moment (an ISO time with a zone, such as a due-back time) as the calendar day it falls on in India:
 * "2026-12-19T19:00:00.000Z" is half past midnight on 20 December in IST, so it shows "20 Dec 2026".
 */
export function formatInstantDate(instant: string): string {
  const time = new Date(instant);
  if (Number.isNaN(time.getTime())) return instant;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(time);
  return formatDate(parts);
}

const INDIA_OFFSET_MINUTES = 330;

/**
 * A moment as the value a date-and-time input holds, in India time: "2026-12-19T10:42:00.000Z" is "2026-12-19T16:12".
 * India has no daylight saving, so the zone is a fixed +05:30.
 */
export function instantToIndiaLocal(instant: string): string {
  const time = new Date(instant);
  if (Number.isNaN(time.getTime())) return '';
  return new Date(time.getTime() + INDIA_OFFSET_MINUTES * 60_000).toISOString().slice(0, 16);
}

/** The other way: what staff typed in a date-and-time input, read as India time, becomes an ISO moment (UTC). */
export function indiaLocalToInstant(local: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return undefined;
  const time = new Date(`${local}:00+05:30`);
  return Number.isNaN(time.getTime()) ? undefined : time.toISOString();
}

/** Formats a moment as the clock time in India: "2026-12-19T10:42:00.000Z" is "4:12 pm". */
export function formatInstantTime(instant: string): string {
  const time = new Date(instant);
  if (Number.isNaN(time.getTime())) return instant;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(time)
    .toLowerCase();
}

/**
 * Formats a moment as the day and clock time in India: "2026-12-19T10:42:00.000Z" is "19 Dec 2026, 4:12 pm".
 * Used where the time of day matters, such as when a farmer called.
 */
export function formatInstantDateTime(instant: string): string {
  const time = formatInstantTime(instant);
  return time === instant ? instant : `${formatInstantDate(instant)}, ${time}`;
}
