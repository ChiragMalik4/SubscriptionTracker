/**
 * Calendar dates as ISO `YYYY-MM-DD` strings. All arithmetic is done on calendar days in UTC,
 * so results never depend on the device time zone or daylight-saving transitions.
 */

/** A calendar date in `YYYY-MM-DD` form, e.g. `'2026-03-31'`. */
export type IsoDate = string;

type DateParts = { year: number; month: number; day: number };

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Days in `month` (1–12) of `year`. */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function matchParts(value: string): DateParts | null {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return { year, month, day };
}

/** True for a real calendar date in strict `YYYY-MM-DD` form (rejects e.g. `2026-02-30`). */
export function isIsoDate(value: unknown): value is IsoDate {
  return typeof value === 'string' && matchParts(value) !== null;
}

function parse(date: IsoDate): DateParts {
  const parts = matchParts(date);
  if (!parts) {
    throw new RangeError(`Invalid ISO date (expected YYYY-MM-DD): ${date}`);
  }
  return parts;
}

function format({ year, month, day }: DateParts): IsoDate {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function toDayNumber({ year, month, day }: DateParts): number {
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

function fromDayNumber(dayNumber: number): DateParts {
  const date = new Date(dayNumber * MS_PER_DAY);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return format(fromDayNumber(toDayNumber(parse(date)) + days));
}

/**
 * Adds calendar months, clamping to the last day of the target month:
 * `addMonths('2026-01-31', 1)` → `'2026-02-28'`, `addMonths('2024-02-29', 12)` → `'2025-02-28'`.
 */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const { year, month, day } = parse(date);
  const monthIndex = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(monthIndex / 12);
  const targetMonth = (monthIndex % 12) + 1;
  return format({
    year: targetYear,
    month: targetMonth,
    day: Math.min(day, daysInMonth(targetYear, targetMonth)),
  });
}

/** Whole calendar days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return toDayNumber(parse(to)) - toDayNumber(parse(from));
}

/** Whole calendar months from `from`'s month to `to`'s month, ignoring the day. */
export function monthsBetween(from: IsoDate, to: IsoDate): number {
  const a = parse(from);
  const b = parse(to);
  return (b.year - a.year) * 12 + (b.month - a.month);
}

/** -1, 0 or 1. ISO dates sort lexicographically, so plain string comparison is exact. */
export function compareIsoDates(a: IsoDate, b: IsoDate): -1 | 0 | 1 {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The local calendar date of a JS `Date` (e.g. "today" for `new Date()`). */
export function toIsoDate(date: Date): IsoDate {
  return format({ year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() });
}

/** First and last day of the month containing `date`. */
export function monthBounds(date: IsoDate): { start: IsoDate; end: IsoDate } {
  const { year, month } = parse(date);
  return {
    start: format({ year, month, day: 1 }),
    end: format({ year, month, day: daysInMonth(year, month) }),
  };
}

/**
 * `months` whole calendar months ending with the month containing `date` (inclusive), e.g.
 * `monthSpan('2026-03-10', 3)` → 1 Jan – 31 Mar 2026. Whole months keep periods comparable.
 */
export function monthSpan(date: IsoDate, months: number): { start: IsoDate; end: IsoDate } {
  if (!Number.isInteger(months) || months < 1) {
    throw new RangeError(`Month count must be a positive integer, got ${months}`);
  }
  const { start, end } = monthBounds(date);
  // Stepping back from the 1st never clamps.
  return { start: addMonths(start, -(months - 1)), end };
}

/**
 * Period-to-date ranges for comparisons: `current` runs from the 1st of the first of `months`
 * calendar months (ending with today's month) to `today`; `previous` is the same span shifted
 * back by `months` months, its end clamped to shorter months (31 Mar → 28 Feb).
 */
export function periodsToDate(
  today: IsoDate,
  months: number,
): { current: { start: IsoDate; end: IsoDate }; previous: { start: IsoDate; end: IsoDate } } {
  const { start } = monthSpan(today, months);
  return {
    current: { start, end: today },
    previous: { start: addMonths(start, -months), end: addMonths(today, -months) },
  };
}

/** A local-midnight `Date` for an ISO date (for native date pickers). Inverse of `toIsoDate`. */
export function toLocalDate(date: IsoDate): Date {
  const { year, month, day } = parse(date);
  const local = new Date(year, month - 1, day);
  local.setFullYear(year); // years 0–99 would otherwise map to 1900–1999
  return local;
}

const displayFormatters = new Map<string, Intl.DateTimeFormat>();

/** Human-readable date, e.g. `formatIsoDate('2026-04-07', 'en-IN')` → "7 Apr 2026". */
export function formatIsoDate(date: IsoDate, locale: string): string {
  let formatter = displayFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    displayFormatters.set(locale, formatter);
  }
  const { year, month, day } = parse(date);
  return formatter.format(new Date(Date.UTC(year, month - 1, day)));
}

const monthFormatters = new Map<string, Intl.DateTimeFormat>();

/** Month name, e.g. `formatIsoMonth('2026-04-07', 'en-IN')` → "Apr" (`narrow` → "A"). */
export function formatIsoMonth(
  date: IsoDate,
  locale: string,
  width: 'short' | 'narrow' = 'short',
): string {
  const key = `${locale}|${width}`;
  let formatter = monthFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { month: width, timeZone: 'UTC' });
    monthFormatters.set(key, formatter);
  }
  const { year, month } = parse(date);
  return formatter.format(new Date(Date.UTC(year, month - 1, 1)));
}

const monthYearFormatters = new Map<string, Intl.DateTimeFormat>();

/** Month and year, e.g. `formatIsoMonthYear('2026-04-07', 'en-IN')` → "April 2026". */
export function formatIsoMonthYear(date: IsoDate, locale: string): string {
  let formatter = monthYearFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    monthYearFormatters.set(locale, formatter);
  }
  const { year, month } = parse(date);
  return formatter.format(new Date(Date.UTC(year, month - 1, 1)));
}
