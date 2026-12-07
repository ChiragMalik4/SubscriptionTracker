import { APP_CONFIG } from '@/config/app.config';
import { yearlyCost } from '@/domain/billing/billing';
import { type IsoDate } from '@/domain/date/isoDate';
import { type Conversion, convertAmount } from '@/domain/money/exchange';
import { type MinorUnits } from '@/domain/money/money';
import { type Payment } from '@/domain/payment/payment.types';
import { nextDueDate } from '@/domain/payment/paymentSchedule';
import {
  CATEGORY_LABELS,
  SUBSCRIPTION_CATEGORIES,
  type SubscriptionCategory,
  type SubscriptionStatus,
} from '@/domain/subscription/subscription';
import { type Subscription } from '@/domain/subscription/subscription.types';

export type StatusFilter = 'all' | SubscriptionStatus;
export type CategoryFilter = 'all' | SubscriptionCategory;
export type ListSort = 'next-payment' | 'name' | 'price';

/** What the Subscriptions list shows: local screen state, never persisted. */
export type ListQuery = {
  /** Raw text as typed; matched against names after `normalizeSearchText`. */
  search: string;
  status: StatusFilter;
  category: CategoryFilter;
  sort: ListSort;
};

export const DEFAULT_LIST_QUERY: ListQuery = {
  search: '',
  status: 'all',
  category: 'all',
  sort: 'next-payment',
};

export const STATUS_FILTERS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'cancelled', label: 'Cancelled' },
];

export const LIST_SORT_CHOICES: readonly { value: ListSort; label: string }[] = [
  { value: 'next-payment', label: 'Next payment' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'price', label: 'Price (highest first)' },
];

const SORT_SUMMARIES: Record<ListSort, string> = {
  'next-payment': 'Sorted by next payment',
  name: 'Sorted by name',
  price: 'Sorted by price',
};

export type SubscriptionListRow = {
  subscription: Subscription;
  nextDue: IsoDate | null;
  /** Yearly cost in the display currency, for the price sort (null: no exchange rate). */
  yearlyPrice: MinorUnits | null;
};
export type CategoryOption = { value: CategoryFilter; label: string; count: number };

export type SubscriptionListView = {
  rows: SubscriptionListRow[];
  /** Per status, within the current search and category. */
  statusCounts: Record<StatusFilter, number>;
  /**
   * "All categories" plus every category any subscription has (domain order), and the selected
   * one even if none has it. Counts are within the current search and status.
   */
  categoryOptions: CategoryOption[];
};

// One collator for all name comparisons: case- and accent-insensitive, numbers in natural order.
const nameCollator = new Intl.Collator(APP_CONFIG.locale, { sensitivity: 'base', numeric: true });
const COMBINING_MARKS = /[̀-ͯ]/g;

/** Lower-cases, strips accents and collapses whitespace, so "  Café  Club" matches "cafe club". */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Search, status or category narrow the list; sorting never does. */
export function isFilteredQuery(query: ListQuery): boolean {
  return (
    normalizeSearchText(query.search) !== '' || query.status !== 'all' || query.category !== 'all'
  );
}

/** Whether the filter panel holds non-default choices (shown as a summary while it is closed). */
export function hasPanelSettings(query: ListQuery): boolean {
  return query.category !== 'all' || query.sort !== DEFAULT_LIST_QUERY.sort;
}

/** E.g. "Music · Sorted by price". */
export function panelSummary(query: ListQuery): string {
  const parts: string[] = [];
  if (query.category !== 'all') parts.push(CATEGORY_LABELS[query.category]);
  if (query.sort !== DEFAULT_LIST_QUERY.sort) parts.push(SORT_SUMMARIES[query.sort]);
  return parts.join(' · ');
}

/** E.g. `No cancelled subscriptions in Music match “net”.` */
export function noResultsMessage(query: ListQuery): string {
  const status = query.status === 'all' ? '' : `${query.status} `;
  const category = query.category === 'all' ? '' : ` in ${CATEGORY_LABELS[query.category]}`;
  const search = query.search.trim();
  return `No ${status}subscriptions${category}${search ? ` match “${search}”` : ''}.`;
}

/**
 * The rows to show for `query`: search (name only), status and category filters, then the sort.
 * - `next-payment` (default): soonest next unpaid occurrence first, so overdue ones lead; rows without
 *   one (cancelled subscriptions) go last.
 * - `name`: A–Z, case- and accent-insensitive.
 * - `price`: highest yearly cost first, so different billing cycles compare fairly.
 * Every sort breaks ties by name, then id, so the order is stable.
 */
export function buildSubscriptionList(
  subscriptions: readonly Subscription[],
  payments: readonly Payment[],
  query: ListQuery,
  conversion: Conversion,
): SubscriptionListView {
  const search = normalizeSearchText(query.search);
  const matching = subscriptions.filter(
    (s) => search === '' || normalizeSearchText(s.name).includes(search),
  );
  const inStatus = (s: Subscription) => query.status === 'all' || s.status === query.status;
  const inCategory = (s: Subscription) => query.category === 'all' || s.category === query.category;

  const byCategory = matching.filter(inCategory);
  const active = byCategory.filter((s) => s.status === 'active').length;
  const statusCounts = { all: byCategory.length, active, cancelled: byCategory.length - active };

  const byStatus = matching.filter(inStatus);
  const present = new Set(subscriptions.map((s) => s.category));
  const categoryOptions: CategoryOption[] = [
    { value: 'all', label: 'All categories', count: byStatus.length },
    ...SUBSCRIPTION_CATEGORIES.filter((c) => present.has(c) || c === query.category).map((c) => ({
      value: c,
      label: CATEGORY_LABELS[c],
      count: byStatus.filter((s) => s.category === c).length,
    })),
  ];

  // Next due dates and converted prices are computed once per row, not per comparison.
  const rows = byStatus.filter(inCategory).map((subscription) => ({
    subscription,
    nextDue: nextDueDate(subscription, payments),
    yearlyPrice: convertAmount(
      yearlyCost(subscription.amount, subscription.billingCycle),
      subscription.currency,
      conversion,
    ),
  }));
  rows.sort((a, b) => compareRows(a, b, query.sort));

  return { rows, statusCounts, categoryOptions };
}

function compareRows(a: SubscriptionListRow, b: SubscriptionListRow, sort: ListSort): number {
  return compareBySort(a, b, sort) || compareByName(a.subscription, b.subscription);
}

function compareBySort(a: SubscriptionListRow, b: SubscriptionListRow, sort: ListSort): number {
  switch (sort) {
    case 'name':
      return 0;
    case 'price':
      // Compared in the display currency; prices without an exchange rate go last.
      if (a.yearlyPrice === b.yearlyPrice) return 0;
      if (a.yearlyPrice === null) return 1;
      if (b.yearlyPrice === null) return -1;
      return b.yearlyPrice - a.yearlyPrice;
    case 'next-payment':
      if (a.nextDue === b.nextDue) return 0;
      if (a.nextDue === null) return 1;
      if (b.nextDue === null) return -1;
      return a.nextDue < b.nextDue ? -1 : 1;
  }
}

function compareByName(a: Subscription, b: Subscription): number {
  return nameCollator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
