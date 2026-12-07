/**
 * Money is always represented as an integer amount of the currency's minor unit
 * (e.g. paise for INR) to avoid floating-point rounding errors in totals.
 */

/**
 * ISO 4217 codes the app supports. All use 2 minor-unit digits and a '.' decimal separator in
 * their formatting locale, so stored amounts and `parseMoneyInput` work unchanged for every one.
 * Every subscription and payment stores its own currency; the display currency setting only
 * changes how totals are shown (converted with `exchange.ts`), never a stored amount.
 */
export const SUPPORTED_CURRENCIES = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'AUD',
  'CAD',
  'SGD',
  'AED',
] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

/** English number-formatting locale per currency, for native grouping ($100,000.00, ₹1,00,000.00). */
export const CURRENCY_LOCALES: Readonly<Record<CurrencyCode, string>> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'en-IE',
  GBP: 'en-GB',
  AUD: 'en-AU',
  CAD: 'en-CA',
  SGD: 'en-SG',
  AED: 'en-AE',
};

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return (SUPPORTED_CURRENCIES as readonly unknown[]).includes(value);
}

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

/** The currency's symbol in `locale` (its own locale by default), e.g. "₹", "$", "AED". */
export function currencySymbol(
  currency: CurrencyCode,
  locale: string = CURRENCY_LOCALES[currency],
): string {
  const part = getCurrencyFormatter(currency, locale)
    .formatToParts(0)
    .find((p) => p.type === 'currency');
  return part?.value ?? currency;
}

let currencyMarkPattern: RegExp | null = null;

/** Matches the symbol or code of any supported currency (longest first). */
function currencyMarks(): RegExp {
  if (!currencyMarkPattern) {
    const marks = new Set<string>(['₹']);
    for (const code of SUPPORTED_CURRENCIES) {
      marks.add(code);
      marks.add(currencySymbol(code));
    }
    const escaped = [...marks]
      .sort((a, b) => b.length - a.length)
      .map((mark) => mark.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    currencyMarkPattern = new RegExp(escaped.join('|'), 'gi');
  }
  return currencyMarkPattern;
}

const MONEY_INPUT_PATTERN = /^(\d{1,9})(?:\.(\d{0,2}))?$/;

/**
 * Parses a user-typed amount into minor units without floating-point maths:
 * `'1,499.5'` → `149950`, `'₹649'` → `64900`, `'$12'` → `1200`. Accepts grouping commas, spaces and
 * the symbol or code of a supported currency, at most 2 decimals and 9 integer digits. Returns `null`
 * for anything else.
 */
export function parseMoneyInput(text: string): MinorUnits | null {
  const cleaned = text.replace(currencyMarks(), '').replace(/[\s,]/g, '');
  const match = MONEY_INPUT_PATTERN.exec(cleaned);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number((match[2] ?? '').padEnd(2, '0'));
  return major * 100 + minor;
}

/**
 * Formats minor units as an editable input string: `64900` → `'649'`, `149950` → `'1499.50'`.
 * No currency symbol or grouping, so it round-trips through `parseMoneyInput`.
 */
export function formatMoneyInput(amount: MinorUnits): string {
  assertMinorUnits(amount);
  const major = Math.floor(amount / 100);
  const minor = amount % 100;
  return minor === 0 ? String(major) : `${major}.${String(minor).padStart(2, '0')}`;
}
