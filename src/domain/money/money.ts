/**
 * Money is always represented as an integer amount of the currency's minor unit
 * (e.g. paise for INR) to avoid floating-point rounding errors in totals.
 */

/** ISO 4217 codes supported by the app. Extend when multi-currency support lands. */
export type CurrencyCode = 'INR';

/** Integer amount in the currency's minor unit (e.g. 149900 = ₹1,499.00). */
export type MinorUnits = number;

const formatterCache = new Map<string, Intl.NumberFormat>();

function getCurrencyFormatter(currency: CurrencyCode, locale: string): Intl.NumberFormat {
  const key = `${locale}|${currency}`;
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: 'currency', currency });
    formatterCache.set(key, formatter);
  }
  return formatter;
}

function assertMinorUnits(amount: MinorUnits): void {
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(`Money amounts must be safe integers in minor units, received: ${amount}`);
  }
}

/** Formats a minor-unit amount for display, e.g. `formatMoney(149900, 'INR', 'en-IN')` → "₹1,499.00". */
export function formatMoney(amount: MinorUnits, currency: CurrencyCode, locale: string): string {
  assertMinorUnits(amount);
  const formatter = getCurrencyFormatter(currency, locale);
  const fractionDigits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount / 10 ** fractionDigits);
}
