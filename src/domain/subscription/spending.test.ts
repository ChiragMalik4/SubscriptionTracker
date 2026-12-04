import { chargesInRange, recurringSpend, spendByCategory, upcomingRenewals } from './spending';
import { type Subscription } from './subscription.types';

function sub(overrides: Partial<Subscription> & Pick<Subscription, 'id'>): Subscription {
  return {
    name: overrides.id,
    amount: 10000,
    billingCycle: 'monthly',
    anchorDate: '2026-01-10',
    category: 'other',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const netflix = sub({
  id: 'netflix',
  amount: 64900,
  category: 'entertainment',
  anchorDate: '2026-01-07',
});
const icloud = sub({ id: 'icloud', amount: 7500, category: 'cloud', anchorDate: '2026-01-20' });
const domain = sub({
  id: 'domain',
  amount: 120000,
  billingCycle: 'yearly',
  category: 'utilities',
  anchorDate: '2025-06-15',
});
const gym = sub({
  id: 'gym',
  amount: 50000,
  billingCycle: 'weekly',
  category: 'health',
  anchorDate: '2026-01-05',
  status: 'cancelled',
});
const all = [netflix, icloud, domain, gym];

describe('recurringSpend', () => {
  it('sums active subscriptions normalised per month and per year', () => {
    // 64900 + 7500 + 120000/12 = 82400
    expect(recurringSpend(all, 'month')).toBe(82400);
    expect(recurringSpend(all, 'year')).toBe(64900 * 12 + 7500 * 12 + 120000);
  });

  it('rounds the total once instead of per subscription', () => {
    const yearlies = [1, 2, 3].map((n) =>
      sub({ id: `y${n}`, amount: 100, billingCycle: 'yearly' }),
    );
    // 3 × 8.33 → 25 (rounding each would give 24)
    expect(recurringSpend(yearlies, 'month')).toBe(25);
  });

  it('is zero with no active subscriptions', () => {
    expect(recurringSpend([], 'month')).toBe(0);
    expect(recurringSpend([gym], 'month')).toBe(0);
  });
});

describe('spendByCategory', () => {
  it('groups active spend by category, largest first, with shares summing to 1', () => {
    const result = spendByCategory(all, 'month');
    expect(result.map((r) => r.category)).toEqual(['entertainment', 'utilities', 'cloud']);
    expect(result[0]).toMatchObject({ amount: 64900 });
    expect(result.reduce((sum, r) => sum + r.share, 0)).toBeCloseTo(1);
    expect(result.some((r) => r.category === 'health')).toBe(false);
  });

  it('returns an empty list when there is nothing to spend', () => {
    expect(spendByCategory([gym], 'month')).toEqual([]);
  });
});

describe('chargesInRange', () => {
  it('sums actual charges in the range, ignoring cancelled subscriptions', () => {
    // Feb 2026: netflix (Feb 7) + icloud (Feb 20); domain renews in June.
    expect(chargesInRange(all, '2026-02-01', '2026-02-28')).toBe(64900 + 7500);
    expect(chargesInRange(all, '2026-06-01', '2026-06-30')).toBe(64900 + 7500 + 120000);
  });

  it('counts multiple weekly charges', () => {
    const weekly = sub({ id: 'w', amount: 1000, billingCycle: 'weekly', anchorDate: '2026-01-05' });
    expect(chargesInRange([weekly], '2026-02-01', '2026-02-28')).toBe(4000);
  });
});

describe('upcomingRenewals', () => {
  it('lists active renewals within the window, soonest first', () => {
    const result = upcomingRenewals(all, '2026-04-05', 30);
    expect(result.map((r) => [r.subscription.id, r.date, r.daysUntil])).toEqual([
      ['netflix', '2026-04-07', 2],
      ['icloud', '2026-04-20', 15],
    ]);
  });

  it('includes renewals due today and on the last day of the window', () => {
    const result = upcomingRenewals([netflix, icloud], '2026-04-07', 13);
    expect(result.map((r) => r.daysUntil)).toEqual([0, 13]);
  });

  it('breaks ties by name', () => {
    const a = sub({ id: 'b', name: 'Bravo', anchorDate: '2026-01-10' });
    const b = sub({ id: 'a', name: 'Alpha', anchorDate: '2026-01-10' });
    expect(upcomingRenewals([a, b], '2026-02-01', 30).map((r) => r.subscription.name)).toEqual([
      'Alpha',
      'Bravo',
    ]);
  });
});
