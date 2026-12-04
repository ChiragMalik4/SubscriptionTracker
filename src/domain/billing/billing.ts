import {
  addDays,
  addMonths,
  compareIsoDates,
  daysBetween,
  type IsoDate,
  monthsBetween,
} from '@/domain/date/isoDate';
import { type MinorUnits } from '@/domain/money/money';

export const BILLING_CYCLES = ['weekly', 'monthly', 'quarterly', 'yearly'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

type CycleRule = { unit: 'day' | 'month'; length: number; perYear: number };

/** Weekly cost normalisation uses 52 billing weeks per year. */
const CYCLE_RULES: Record<BillingCycle, CycleRule> = {
  weekly: { unit: 'day', length: 7, perYear: 52 },
  monthly: { unit: 'month', length: 1, perYear: 12 },
  quarterly: { unit: 'month', length: 3, perYear: 4 },
  yearly: { unit: 'month', length: 12, perYear: 1 },
};

export function billingPeriodsPerYear(cycle: BillingCycle): number {
  return CYCLE_RULES[cycle].perYear;
}

/**
 * The `index`-th billing date (0 = the anchor). Always computed from the anchor, never by
 * stepping from the previous date, so month-end anchors do not drift:
 * a Jan 31 monthly anchor bills Feb 28 (or 29), then Mar 31 — not Mar 28.
 */
export function billingDateAt(anchor: IsoDate, cycle: BillingCycle, index: number): IsoDate {
  if (!Number.isInteger(index) || index < 0) {
    throw new RangeError(`Billing index must be a non-negative integer, received: ${index}`);
  }
  const { unit, length } = CYCLE_RULES[cycle];
  return unit === 'day' ? addDays(anchor, index * length) : addMonths(anchor, index * length);
}

/** Index of the first billing date on or after `date`. */
function firstIndexOnOrAfter(anchor: IsoDate, cycle: BillingCycle, date: IsoDate): number {
  if (compareIsoDates(anchor, date) >= 0) return 0;
  const { unit, length } = CYCLE_RULES[cycle];
  if (unit === 'day') {
    return Math.ceil(daysBetween(anchor, date) / length);
  }
  // Occurrence n falls in month (anchor month + n·length), so this estimate is never too high.
  let index = Math.floor(monthsBetween(anchor, date) / length);
  while (compareIsoDates(billingDateAt(anchor, cycle, index), date) < 0) {
    index += 1;
  }
  return index;
}

/**
 * The next billing date on or after `onOrAfter` (usually today). A charge due today counts as
 * "next". If the anchor is in the future, the anchor itself is returned.
 */
export function nextBillingDate(anchor: IsoDate, cycle: BillingCycle, onOrAfter: IsoDate): IsoDate {
  return billingDateAt(anchor, cycle, firstIndexOnOrAfter(anchor, cycle, onOrAfter));
}

/** The latest billing date on or before `onOrBefore`, or `null` if that is before the anchor. */
export function previousBillingDate(
  anchor: IsoDate,
  cycle: BillingCycle,
  onOrBefore: IsoDate,
): IsoDate | null {
  if (compareIsoDates(onOrBefore, anchor) < 0) return null;
  const index = firstIndexOnOrAfter(anchor, cycle, onOrBefore);
  const date = billingDateAt(anchor, cycle, index);
  // index > 0 here: index 0 is the anchor, which is on or before `onOrBefore`.
  return date === onOrBefore ? date : billingDateAt(anchor, cycle, index - 1);
}

/** Whether `date` is one of the subscription's billing dates (the anchor or a later one). */
export function isBillingDate(anchor: IsoDate, cycle: BillingCycle, date: IsoDate): boolean {
  return compareIsoDates(date, anchor) >= 0 && nextBillingDate(anchor, cycle, date) === date;
}

/** All billing dates in the inclusive range `[from, to]`, in order. */
export function billingDatesInRange(
  anchor: IsoDate,
  cycle: BillingCycle,
  from: IsoDate,
  to: IsoDate,
): IsoDate[] {
  const dates: IsoDate[] = [];
  for (let index = firstIndexOnOrAfter(anchor, cycle, from); ; index += 1) {
    const date = billingDateAt(anchor, cycle, index);
    if (compareIsoDates(date, to) > 0) return dates;
    dates.push(date);
  }
}

export type CostPeriod = 'month' | 'year';

/** Exact yearly cost in minor units (an integer, since periods per year are whole numbers). */
export function yearlyCost(amount: MinorUnits, cycle: BillingCycle): MinorUnits {
  return amount * CYCLE_RULES[cycle].perYear;
}

/**
 * Cost of one subscription normalised to a month or a year, rounded to whole minor units.
 * For totals, sum `yearlyCost` and round once (see spending.ts) to avoid accumulated rounding.
 */
export function normalizeCost(
  amount: MinorUnits,
  cycle: BillingCycle,
  per: CostPeriod,
): MinorUnits {
  const perYear = yearlyCost(amount, cycle);
  return per === 'year' ? perYear : Math.round(perYear / 12);
}

export const BILLING_CYCLE_LABELS: Record<BillingCycle, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
};

/** Noun for "₹649 / month". */
export const BILLING_CYCLE_UNITS: Record<BillingCycle, string> = {
  weekly: 'week',
  monthly: 'month',
  quarterly: 'quarter',
  yearly: 'year',
};
