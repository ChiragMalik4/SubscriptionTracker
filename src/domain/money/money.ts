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

const MONEY_INPUT_PATTERN = /^(\d{1,9})(?:\.(\d{0,2}))?$/;

/**
 * Parses a user-typed rupee amount into paise without floating-point maths:
 * `'1,499.5'` → `149950`, `'₹649'` → `64900`. Accepts grouping commas, spaces and a leading ₹,
 * at most 2 decimals and 9 integer digits. Returns `null` for anything else.
 */
export function parseMoneyInput(text: string): MinorUnits | null {
  const cleaned = text.replace(/[\s,₹]/g, '');
  const match = MONEY_INPUT_PATTERN.exec(cleaned);
  if (!match) return null;
  const rupees = Number(match[1]);
  const paise = Number((match[2] ?? '').padEnd(2, '0'));
  return rupees * 100 + paise;
}

/**
 * Formats paise as an editable input string: `64900` → `'649'`, `149950` → `'1499.50'`.
 * No currency symbol or grouping, so it round-trips through `parseMoneyInput`.
 */
export function formatMoneyInput(amount: MinorUnits): string {
  assertMinorUnits(amount);
  const rupees = Math.floor(amount / 100);
  const paise = amount % 100;
  return paise === 0 ? String(rupees) : `${rupees}.${String(paise).padStart(2, '0')}`;
}
