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
