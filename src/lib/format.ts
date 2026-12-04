import { APP_CONFIG } from '@/config/app.config';
import { formatIsoDate, formatIsoMonth, type IsoDate } from '@/domain/date/isoDate';
import { formatMoney, type MinorUnits } from '@/domain/money/money';

/** Display helpers bound to the app currency and locale. Shared by every feature. */

export const money = (amount: MinorUnits) =>
  formatMoney(amount, APP_CONFIG.currency, APP_CONFIG.locale);

/** "7 Apr 2026". */
export const displayDate = (date: IsoDate) => formatIsoDate(date, APP_CONFIG.locale);

/** "1 Mar 2026 – 5 Mar 2026", or a single date when the period is one day. */
export const displayPeriod = (start: IsoDate, end: IsoDate) =>
  start === end ? displayDate(start) : `${displayDate(start)} – ${displayDate(end)}`;

/** "Apr" (or "A" when `narrow`) for the month containing `date`. */
export const monthLabel = (date: IsoDate, width: 'short' | 'narrow' = 'short') =>
  formatIsoMonth(date, APP_CONFIG.locale, width);

/** "today", "tomorrow", "in 5 days". */
export function relativeDays(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}
