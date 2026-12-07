import { buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { type Conversion } from '@/domain/money/exchange';
import { type Payment } from '@/domain/payment/payment.types';
import { type Subscription } from '@/domain/subscription/subscription.types';

import {
  buildSubscriptionList as buildWithConversion,
  DEFAULT_LIST_QUERY,
  hasPanelSettings,
  isFilteredQuery,
  type ListQuery,
  noResultsMessage,
  normalizeSearchText,
  panelSummary,
} from './subscriptionList';

// Next due (default tracking from 7 Jan): Spotify 7 Jan, Netflix 20 Jan; Adobe and Zoom cancelled.
const netflix = buildSubscription({ id: 'n', name: 'Netflix', anchorDate: '2026-01-20' });
const spotify = buildSubscription({
  id: 's',
  name: 'Spotify',
  anchorDate: '2026-01-07',
  category: 'music',
  amount: 11900,
});
const adobe = buildSubscription({
  id: 'a',
  name: 'Adobe',
  status: 'cancelled',
  category: 'productivity',
  amount: 167500,
});
const zoom = buildSubscription({ id: 'z', name: 'Zoom', status: 'cancelled', amount: 1300 });
const all = [zoom, netflix, adobe, spotify];

const INR: Conversion = { to: 'INR', rates: null };
/** Single-currency lists (INR) need no rates. */
const buildSubscriptionList = (
  subscriptions: readonly Subscription[],
  payments: readonly Payment[],
  listQuery: ListQuery,
) => buildWithConversion(subscriptions, payments, listQuery, INR);

const query = (overrides: Partial<ListQuery> = {}): ListQuery => ({
  ...DEFAULT_LIST_QUERY,
  ...overrides,
});
const ids = (subscriptions = all, overrides: Partial<ListQuery> = {}, payments = []) =>
  buildSubscriptionList(subscriptions, payments, query(overrides)).rows.map(
    (row) => row.subscription.id,
  );

describe('buildSubscriptionList: default order (next payment)', () => {
  it('lists active by next due date, then cancelled by name', () => {
    expect(ids()).toEqual(['s', 'n', 'a', 'z']);
  });

  it('orders by the next unpaid occurrence, so recorded payments move a subscription down', () => {
    const payments = [
      buildPaidPayment({ id: 'p1', subscriptionId: 's', dueDate: '2026-01-07' }),
      buildPaidPayment({ id: 'p2', subscriptionId: 's', dueDate: '2026-02-07' }),
    ];
    // Spotify is next due 7 Mar, Netflix 20 Jan.
    const view = buildSubscriptionList(all, payments, query({ status: 'active' }));
    expect(view.rows.map((r) => r.subscription.name)).toEqual(['Netflix', 'Spotify']);
  });

  it('returns each row with its next due date (null when cancelled)', () => {
    const { rows } = buildSubscriptionList(all, [], DEFAULT_LIST_QUERY);
    expect(rows.map((r) => [r.subscription.id, r.nextDue])).toEqual([
      ['s', '2026-01-07'],
      ['n', '2026-01-20'],
      ['a', null],
      ['z', null],
    ]);
  });

  it('breaks equal dates by name, then id', () => {
    const b1 = buildSubscription({ id: 'b1', name: 'beta' });
    const b2 = buildSubscription({ id: 'b2', name: 'Beta' });
    const alpha = buildSubscription({ id: 'x', name: 'Alpha' });
    expect(ids([b2, alpha, b1])).toEqual(['x', 'b1', 'b2']);
  });
});

describe('buildSubscriptionList: sorting', () => {
  it('sorts by name A–Z across statuses, ignoring case and accents', () => {
    const cafe = buildSubscription({ id: 'c', name: 'café club' });
    const cable = buildSubscription({ id: 'k', name: 'Cable TV', status: 'cancelled' });
    expect(ids([...all, cafe, cable], { sort: 'name' })).toEqual(['a', 'k', 'c', 'n', 's', 'z']);
  });

  it('sorts names with numbers naturally', () => {
    const plan10 = buildSubscription({ id: '10', name: 'Plan 10' });
    const plan2 = buildSubscription({ id: '2', name: 'Plan 2' });
    expect(ids([plan10, plan2], { sort: 'name' })).toEqual(['2', '10']);
  });

  it('sorts by yearly cost, highest first, so different cycles compare fairly', () => {
    const weekly = buildSubscription({
      id: 'w',
      name: 'Weekly',
      amount: 10000,
      billingCycle: 'weekly',
    }); // ₹5,200/yr
    const yearly = buildSubscription({
      id: 'y',
      name: 'Yearly',
      amount: 500000,
      billingCycle: 'yearly',
    }); // ₹5,000/yr
    const monthly = buildSubscription({ id: 'm', name: 'Monthly', amount: 45000 }); // ₹5,400/yr
    const quarterly = buildSubscription({
      id: 'q',
      name: 'Quarterly',
      amount: 100000,
      billingCycle: 'quarterly',
    }); // ₹4,000/yr
    expect(ids([yearly, quarterly, weekly, monthly], { sort: 'price' })).toEqual([
      'm',
      'w',
      'y',
      'q',
    ]);
  });

  it('includes cancelled subscriptions in the price order and breaks ties by name', () => {
    const twin = buildSubscription({ id: 't', name: 'Apple TV', amount: 64900 }); // same as Netflix
    expect(ids([...all, twin], { sort: 'price' })).toEqual(['a', 't', 'n', 's', 'z']);
  });

  it('compares prices in the display currency, with unconvertible ones last', () => {
    const usd = buildSubscription({ id: 'u', name: 'US', currency: 'USD', amount: 1000 });
    const aed = buildSubscription({ id: 'd', name: 'Dubai', currency: 'AED', amount: 999999 });
    const inr = buildSubscription({ id: 'i', name: 'India', amount: 100000 });
    const rates = { base: 'INR' as const, observedOn: '2026-12-07', rates: { USD: 0.012 } };
    // US$10.00 a month ≈ ₹833.33, below India's ₹1,000; AED has no rate, so it goes last.
    const order = (amount: number) =>
      buildWithConversion([aed, { ...usd, amount }, inr], [], query({ sort: 'price' }), {
        to: 'INR',
        rates,
      }).rows.map((row) => row.subscription.id);
    expect(order(1000)).toEqual(['i', 'u', 'd']);
    expect(order(1300)).toEqual(['u', 'i', 'd']); // US$13.00 ≈ ₹1,083.33
  });

  it('always puts subscriptions without a next payment date last, by name', () => {
    expect(ids(all, { sort: 'next-payment', status: 'all' }).slice(-2)).toEqual(['a', 'z']);
  });

  it('does not mutate the input', () => {
    const input = [...all];
    buildSubscriptionList(input, [], query({ sort: 'name' }));
    expect(input).toEqual(all);
  });
});

describe('buildSubscriptionList: search and filters', () => {
  it('searches names by any part, ignoring case, surrounding spaces and accents', () => {
    const cafe = buildSubscription({ id: 'c', name: 'Café Club' });
    expect(ids(all, { search: 'FLI' })).toEqual(['n']);
    expect(ids(all, { search: '  spot  ' })).toEqual(['s']);
    expect(ids([...all, cafe], { search: 'cafe' })).toEqual(['c']);
    expect(ids([...all, cafe], { search: 'CAFÉ c' })).toEqual(['c']);
  });

  it('treats blank search as no search', () => {
    expect(ids(all, { search: '   ' })).toEqual(['s', 'n', 'a', 'z']);
  });

  it('searches the name only, not notes or category', () => {
    const noted = buildSubscription({
      id: 'x',
      name: 'Gym',
      notes: 'netflix-like',
      category: 'health',
    });
    expect(ids([...all, noted], { search: 'netflix' })).toEqual(['n']);
    expect(ids([...all, noted], { search: 'health' })).toEqual([]);
  });

  it('filters by status and by category', () => {
    expect(ids(all, { status: 'active' })).toEqual(['s', 'n']);
    expect(ids(all, { status: 'cancelled' })).toEqual(['a', 'z']);
    expect(ids(all, { category: 'entertainment' })).toEqual(['n', 'z']);
    expect(ids(all, { category: 'health' })).toEqual([]);
  });

  it('combines search, status, category and sort', () => {
    expect(ids(all, { status: 'cancelled', category: 'entertainment' })).toEqual(['z']);
    expect(ids(all, { search: 'o', status: 'cancelled' })).toEqual(['a', 'z']);
    expect(ids(all, { search: 'o', status: 'cancelled', sort: 'price' })).toEqual(['a', 'z']);
    expect(ids(all, { search: 'o', category: 'music' })).toEqual(['s']);
    expect(ids(all, { search: 'o', status: 'active', category: 'entertainment' })).toEqual([]);
    expect(ids(all, { search: 'i', sort: 'name' })).toEqual(['n', 's']);
    expect(ids(all, { search: 'i', sort: 'price' })).toEqual(['n', 's']);
    expect(ids(all, { category: 'entertainment', sort: 'price' })).toEqual(['n', 'z']);
  });

  it('handles no subscriptions', () => {
    const view = buildSubscriptionList([], [], query({ search: 'x', category: 'music' }));
    expect(view.rows).toEqual([]);
    expect(view.statusCounts).toEqual({ all: 0, active: 0, cancelled: 0 });
  });
});

describe('buildSubscriptionList: counts and category options', () => {
  it('counts each status with no other filters', () => {
    expect(buildSubscriptionList(all, [], DEFAULT_LIST_QUERY).statusCounts).toEqual({
      all: 4,
      active: 2,
      cancelled: 2,
    });
  });

  it('counts statuses within the search and category, ignoring the selected status', () => {
    const view = buildSubscriptionList(
      all,
      [],
      query({ category: 'entertainment', status: 'active' }),
    );
    expect(view.statusCounts).toEqual({ all: 2, active: 1, cancelled: 1 });
    expect(buildSubscriptionList(all, [], query({ search: 'o' })).statusCounts).toEqual({
      all: 3,
      active: 1,
      cancelled: 2,
    });
  });

  it('offers the categories of all subscriptions, in the domain order, whatever else is filtered', () => {
    const { categoryOptions } = buildSubscriptionList(
      all,
      [],
      query({ search: 'spot', status: 'cancelled' }),
    );
    expect(categoryOptions.map((o) => o.value)).toEqual([
      'all',
      'entertainment',
      'music',
      'productivity',
    ]);
    expect(categoryOptions.map((o) => o.label)).toEqual([
      'All categories',
      'Entertainment',
      'Music',
      'Productivity',
    ]);
  });

  it('counts categories within the search and status, ignoring the selected category', () => {
    const { categoryOptions } = buildSubscriptionList(
      all,
      [],
      query({ status: 'cancelled', category: 'music' }),
    );
    expect(categoryOptions.map((o) => [o.value, o.count])).toEqual([
      ['all', 2],
      ['entertainment', 1],
      ['music', 0],
      ['productivity', 1],
    ]);
  });

  it('keeps the selected category listed when no subscription has it', () => {
    const { categoryOptions, rows } = buildSubscriptionList(all, [], query({ category: 'health' }));
    expect(categoryOptions.find((o) => o.value === 'health')).toEqual({
      value: 'health',
      label: 'Health & Fitness',
      count: 0,
    });
    expect(rows).toEqual([]);
  });
});

describe('query helpers', () => {
  it('normalises search text', () => {
    expect(normalizeSearchText('  Café   CLUB ')).toBe('cafe club');
    expect(normalizeSearchText('   ')).toBe('');
  });

  it('knows when the list is filtered (sorting never filters)', () => {
    expect(isFilteredQuery(DEFAULT_LIST_QUERY)).toBe(false);
    expect(isFilteredQuery(query({ sort: 'price', search: '  ' }))).toBe(false);
    expect(isFilteredQuery(query({ search: 'n' }))).toBe(true);
    expect(isFilteredQuery(query({ status: 'active' }))).toBe(true);
    expect(isFilteredQuery(query({ category: 'music' }))).toBe(true);
  });

  it('summarises the category and sort chosen in the panel', () => {
    expect(hasPanelSettings(DEFAULT_LIST_QUERY)).toBe(false);
    expect(hasPanelSettings(query({ search: 'n', status: 'active' }))).toBe(false);
    expect(hasPanelSettings(query({ sort: 'name' }))).toBe(true);
    expect(panelSummary(query({ sort: 'name' }))).toBe('Sorted by name');
    expect(panelSummary(query({ category: 'music' }))).toBe('Music');
    expect(panelSummary(query({ category: 'cloud', sort: 'price' }))).toBe(
      'Cloud & Storage · Sorted by price',
    );
  });

  it('describes why nothing matches', () => {
    expect(noResultsMessage(query({ status: 'active' }))).toBe('No active subscriptions.');
    expect(noResultsMessage(query({ category: 'music' }))).toBe('No subscriptions in Music.');
    expect(noResultsMessage(query({ search: '  net ' }))).toBe('No subscriptions match “net”.');
    expect(noResultsMessage(query({ search: 'net', status: 'cancelled', category: 'music' }))).toBe(
      'No cancelled subscriptions in Music match “net”.',
    );
  });
});
