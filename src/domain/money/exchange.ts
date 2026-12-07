import { type IsoDate } from '@/domain/date/isoDate';

import { type CurrencyCode, type MinorUnits, SUPPORTED_CURRENCIES } from './money';

/**
 * Currency conversion. Amounts are only ever added within one currency (`CurrencyTotals`); a total
 * in the display currency is made by converting each currency's exact subtotal and rounding once.
 */

/**
 * Exchange rates observed on `observedOn`: `rates[X]` is how many X one `base` buys. The base's own
 * rate is 1 (implicit). Any two currencies in the table convert through the base (cross rate).
 */
export type RateTable = {
  base: CurrencyCode;
  observedOn: IsoDate;
  rates: Readonly<Partial<Record<CurrencyCode, number>>>;
};

/** Target currency and the rates to reach it (`null`: none known — only same-currency amounts). */
export type Conversion = { to: CurrencyCode; rates: RateTable | null };

/** Exact sums per currency, in minor units (may be fractional before conversion, e.g. yearly / 12). */
export type CurrencyTotals = Readonly<Partial<Record<CurrencyCode, number>>>;

export type ConvertedTotal = {
  /** The convertible part, in the target currency, rounded once. */
  amount: MinorUnits;
  /** Amounts with no rate to the target, per original currency (rounded). Never added in. */
  unconverted: CurrencyTotals;
  /** True when nothing was left unconverted. */
  complete: boolean;
};

/** Rounds to whole minor units, halves away from zero. */
export function roundMinor(value: number): MinorUnits {
  const rounded = Math.sign(value) * Math.round(Math.abs(value));
  return rounded === 0 ? 0 : rounded;
}

function rateFromBase(currency: CurrencyCode, table: RateTable): number | null {
  if (currency === table.base) return 1;
  const rate = table.rates[currency];
  return rate !== undefined && Number.isFinite(rate) && rate > 0 ? rate : null;
}

/** How many `to` one `from` buys, or null when the table can't connect them. */
export function rateBetween(
  from: CurrencyCode,
  to: CurrencyCode,
  table: RateTable | null,
): number | null {
  if (from === to) return 1;
  if (!table) return null;
  const fromRate = rateFromBase(from, table);
  const toRate = rateFromBase(to, table);
  return fromRate === null || toRate === null ? null : toRate / fromRate;
}

/** `amount` of `from` in the target currency (rounded), or null without a rate. */
export function convertAmount(
  amount: MinorUnits,
  from: CurrencyCode,
  { to, rates }: Conversion,
): MinorUnits | null {
  const rate = rateBetween(from, to, rates);
  return rate === null ? null : roundMinor(amount * rate);
}

/** Adds `amount` to `currency`'s subtotal (returns a new object). */
export function addToTotals(
  totals: CurrencyTotals,
  currency: CurrencyCode,
  amount: number,
): CurrencyTotals {
  return { ...totals, [currency]: (totals[currency] ?? 0) + amount };
}

/** Exact per-currency sums of `items`. */
export function sumByCurrency(
  items: Iterable<{ currency: CurrencyCode; amount: number }>,
): CurrencyTotals {
  const totals: Partial<Record<CurrencyCode, number>> = {};
  for (const { currency, amount } of items) totals[currency] = (totals[currency] ?? 0) + amount;
  return totals;
}

/** Every subtotal multiplied by `factor` (e.g. 1/12 for a monthly share of a yearly total). */
export function scaleTotals(totals: CurrencyTotals, factor: number): CurrencyTotals {
  const scaled: Partial<Record<CurrencyCode, number>> = {};
  for (const currency of currenciesIn(totals)) scaled[currency] = (totals[currency] ?? 0) * factor;
  return scaled;
}

/** Currencies with a non-zero subtotal, in `SUPPORTED_CURRENCIES` order. */
export function currenciesIn(totals: CurrencyTotals): CurrencyCode[] {
  return SUPPORTED_CURRENCIES.filter((currency) => (totals[currency] ?? 0) !== 0);
}

/**
 * Converts every subtotal it has a rate for and adds them, rounding once at the end; subtotals
 * without a rate are reported in `unconverted` (each rounded) and never added.
 */
export function convertTotals(totals: CurrencyTotals, conversion: Conversion): ConvertedTotal {
  let converted = 0;
  const unconverted: Partial<Record<CurrencyCode, number>> = {};
  for (const currency of currenciesIn(totals)) {
    const amount = totals[currency] ?? 0;
    const rate = rateBetween(currency, conversion.to, conversion.rates);
    if (rate === null) unconverted[currency] = roundMinor(amount);
    else converted += amount * rate;
  }
  return {
    amount: roundMinor(converted),
    unconverted,
    complete: currenciesIn(unconverted).length === 0,
  };
}

/** True when the conversion changed anything: some amount was in another currency. */
export function involvesOtherCurrencies(totals: CurrencyTotals, to: CurrencyCode): boolean {
  return currenciesIn(totals).some((currency) => currency !== to);
}
