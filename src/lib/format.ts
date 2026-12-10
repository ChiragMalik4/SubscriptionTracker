import { APP_CONFIG } from '@/config/app.config';
import {
  formatIsoDate,
  formatIsoMonth,
  formatIsoMonthYear,
  type IsoDate,
} from '@/domain/date/isoDate';
import { type ConvertedTotal, currenciesIn } from '@/domain/money/exchange';
import {
  CURRENCY_LOCALES,
  type CurrencyCode,
  currencySymbol,
  formatMoney,
  type MinorUnits,
  SUPPORTED_CURRENCIES,
} from '@/domain/money/money';

/** Display helpers bound to the app locale. Shared by every feature. */

/** An amount in the chosen display currency, grouped the way that currency is usually written. */
export const money = (amount: MinorUnits, currency: CurrencyCode) =>
  formatMoney(amount, currency, CURRENCY_LOCALES[currency]);

/** Formatting locale whose symbol tells supported currencies apart ("US$", "A$", "CA$"). */
const DISTINCT_SYMBOL_LOCALE = 'en-GB';

function hasSharedSymbol(currency: CurrencyCode): boolean {
  const symbol = currencySymbol(currency);
  return SUPPORTED_CURRENCIES.some(
    (other) => other !== currency && currencySymbol(other) === symbol,
  );
}

/**
 * An amount in its own (original) currency, shown next to amounts in other currencies: currencies
 * that share a symbol in their own locale ("$") get a distinct one ("US$12.99", "A$5.00").
 */
export const originalMoney = (amount: MinorUnits, currency: CurrencyCode) =>
  hasSharedSymbol(currency)
    ? formatMoney(amount, currency, DISTINCT_SYMBOL_LOCALE)
    : money(amount, currency);

/** The symbol to show for `currency` on a screen in `display` (distinct when they differ). */
export const symbolIn = (currency: CurrencyCode, display: CurrencyCode) =>
  currency !== display && hasSharedSymbol(currency)
    ? currencySymbol(currency, DISTINCT_SYMBOL_LOCALE)
    : currencySymbol(currency);

/** `amount` of `currency` for a screen in `display`: plain when they match, distinct otherwise. */
export const moneyIn = (amount: MinorUnits, currency: CurrencyCode, display: CurrencyCode) =>
  currency === display ? money(amount, currency) : originalMoney(amount, currency);

/**
 * A converted total in the display currency; "—" when none of it could be converted (the
 * unconverted amounts are listed by `excludedNote`, never shown with the display symbol).
 */
export function totalText(total: ConvertedTotal, display: CurrencyCode): string {
  const nothingConverted = total.amount === 0 && !total.complete;
  return nothingConverted ? '—' : money(total.amount, display);
}

function listing(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** "Excludes US$12.99 and €5.00 — no exchange rate yet", or null for a complete total. */
export function excludedNote(total: ConvertedTotal): string | null {
  const currencies = currenciesIn(total.unconverted);
  if (currencies.length === 0) return null;
  const amounts = currencies.map((c) => originalMoney(total.unconverted[c] ?? 0, c));
  return `Excludes ${listing(amounts)} — no exchange rate yet`;
}

/** The state of the exchange rates behind converted amounts (structurally `RatesView`). */
export type RatesStatus = {
  rates: { observedOn: IsoDate } | null;
  stale: boolean;
  failure: { kind: 'network' | 'timeout' | 'http' | 'invalid-response' } | null;
  refreshing: boolean;
};

/**
 * "Converted at rates from 5 Dec 2026 · out of date · offline": the rate date, whether the rates
 * are old (48 h), and whether the last update failed (no connection vs the service).
 */
export function ratesNote({ rates, stale, failure, refreshing }: RatesStatus): string {
  const offline = failure?.kind === 'network' || failure?.kind === 'timeout';
  const failed = failure ? (offline ? 'offline' : 'couldn’t update') : null;
  if (!rates) {
    if (refreshing) return 'Getting exchange rates…';
    return failed ? `No exchange rates yet · ${failed}` : 'No exchange rates yet';
  }
  return [
    `Converted at rates from ${displayDate(rates.observedOn)}`,
    stale ? 'out of date' : null,
    failed,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

/** "7 Apr 2026". */
export const displayDate = (date: IsoDate) => formatIsoDate(date, APP_CONFIG.locale);

/** "1 Mar 2026 – 5 Mar 2026", or a single date when the period is one day. */
export const displayPeriod = (start: IsoDate, end: IsoDate) =>
  start === end ? displayDate(start) : `${displayDate(start)} – ${displayDate(end)}`;

/** "April 2026" for the month containing `date`. */
export const monthTitle = (date: IsoDate) => formatIsoMonthYear(date, APP_CONFIG.locale);

/** "Apr" (or "A" when `narrow`) for the month containing `date`. */
export const monthLabel = (date: IsoDate, width: 'short' | 'narrow' = 'short') =>
  formatIsoMonth(date, APP_CONFIG.locale, width);

const timeFormatter = new Intl.DateTimeFormat(APP_CONFIG.locale, {
  hour: 'numeric',
  minute: '2-digit',
});

/** "9:00 am" for minutes since midnight, in the app locale. */
export function timeOfDay(minutesOfDay: number): string {
  const date = new Date(2000, 0, 1, Math.floor(minutesOfDay / 60), minutesOfDay % 60);
  return timeFormatter.format(date);
}

/** "today", "tomorrow", "in 5 days". */
export function relativeDays(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}
