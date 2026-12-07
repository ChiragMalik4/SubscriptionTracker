import { z } from 'zod';

import { addDays, type IsoDate, isIsoDate, toIsoDate } from '@/domain/date/isoDate';
import { type RateTable } from '@/domain/money/exchange';
import { type CurrencyCode, isCurrencyCode } from '@/domain/money/money';

/**
 * Exchange rates from Frankfurter (https://frankfurter.dev, v2: free, no key, blended reference
 * rates). The only module in the app that makes network requests (lint-enforced): it sends just
 * currency codes, never any of the user's data.
 */
export const FRANKFURTER_BASE_URL = 'https://api.frankfurter.dev/v2';
export const RATE_REQUEST_TIMEOUT_MS = 10_000;

export type RateFetchErrorKind =
  /** No connection, DNS failure, refused or reset. */
  | 'network'
  | 'timeout'
  /** The service answered with an error status. */
  | 'http'
  /** The answer wasn't the rates asked for. */
  | 'invalid-response';

export class RateFetchError extends Error {
  constructor(
    readonly kind: RateFetchErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'RateFetchError';
  }
}

export interface ExchangeRateClient {
  /** The latest rates from `base` to each of `quotes` (at least one, none equal to `base`). */
  fetchLatest(base: CurrencyCode, quotes: readonly CurrencyCode[]): Promise<RateTable>;
}

type Fetch = (
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** One rate as Frankfurter v2 returns it (`GET /rates` answers with a bare array of these). */
const rateRecordSchema = z.object({
  date: z.string().refine(isIsoDate),
  base: z.string(),
  quote: z.string(),
  rate: z.number().positive().finite(),
});
const ratesResponseSchema = z.array(rateRecordSchema);

/**
 * Checks a response against the request: every record for `base`, each requested quote exactly
 * once (the identity rate and quotes not asked for are ignored), positive finite rates, and dates
 * no later than tomorrow (time zones) — `observedOn` is the oldest. Throws `invalid-response`.
 */
export function parseRatesResponse(
  body: unknown,
  base: CurrencyCode,
  quotes: readonly CurrencyCode[],
  today: IsoDate,
): RateTable {
  const invalid = (why: string) => new RateFetchError('invalid-response', `Invalid rates: ${why}`);
  const parsed = ratesResponseSchema.safeParse(body);
  if (!parsed.success) throw invalid('unexpected shape');

  const wanted = new Set<CurrencyCode>(quotes);
  const rates: Partial<Record<CurrencyCode, number>> = {};
  let observedOn: IsoDate | null = null;
  for (const record of parsed.data) {
    if (record.base !== base) throw invalid(`base ${record.base}`);
    if (!isCurrencyCode(record.quote) || !wanted.has(record.quote)) continue;
    if (rates[record.quote] !== undefined) throw invalid(`${record.quote} repeated`);
    if (record.date > addDays(today, 1)) throw invalid(`date ${record.date} in the future`);
    rates[record.quote] = record.rate;
    if (observedOn === null || record.date < observedOn) observedOn = record.date;
  }
  const missing = quotes.filter((quote) => rates[quote] === undefined);
  if (missing.length > 0 || observedOn === null) throw invalid(`missing ${missing.join(', ')}`);
  return { base, observedOn, rates };
}

export function createFrankfurterClient({
  fetch: fetchImpl = globalThis.fetch as unknown as Fetch,
  now = () => new Date(),
  timeoutMs = RATE_REQUEST_TIMEOUT_MS,
}: { fetch?: Fetch; now?: () => Date; timeoutMs?: number } = {}): ExchangeRateClient {
  return {
    async fetchLatest(base, quotes) {
      const unique = [...new Set(quotes)].filter((quote) => quote !== base);
      if (unique.length === 0)
        throw new RangeError('fetchLatest needs a quote other than the base');
      const url = `${FRANKFURTER_BASE_URL}/rates?base=${base}&quotes=${unique.join(',')}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let body: unknown;
      try {
        const response = await fetchImpl(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) {
          throw new RateFetchError(
            'http',
            `Rates request failed (${response.status})`,
            response.status,
          );
        }
        try {
          body = await response.json();
        } catch (error) {
          // A body cut short by the timeout is a timeout, not a bad answer.
          if (controller.signal.aborted) throw error;
          throw new RateFetchError('invalid-response', 'Invalid rates: not JSON');
        }
      } catch (error) {
        if (error instanceof RateFetchError) throw error;
        if (controller.signal.aborted) {
          throw new RateFetchError('timeout', 'Rates request timed out');
        }
        throw new RateFetchError('network', 'Rates request failed: no connection');
      } finally {
        clearTimeout(timer);
      }
      return parseRatesResponse(body, base, unique, toIsoDate(now()));
    },
  };
}
