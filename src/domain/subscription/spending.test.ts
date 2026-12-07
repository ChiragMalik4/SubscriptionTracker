import { type Conversion, type RateTable } from '@/domain/money/exchange';

import {
  chargesByCategory,
  chargesInRange,
  monthlyCharges,
  percentChange,
  recurringSpend,
  spendByCategory,
  totalChange,
  upcomingRenewals,
} from './spending';
import { type Subscription } from './subscription.types';

const INR: Conversion = { to: 'INR', rates: null };
const inr = (amount: number) => ({ amount, unconverted: {}, complete: true });

function sub(overrides: Partial<Subscription> & Pick<Subscription, 'id'>): Subscription {
  return {
    name: overrides.id,
    amount: 10000,
    currency: 'INR',
    billingCycle: 'monthly',
    anchorDate: '2026-01-10',
    category: 'other',
    status: 'active',
    paymentsTrackedFrom: '2026-01-10',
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
    expect(recurringSpend(all, 'month', INR).amount).toBe(82400);
    expect(recurringSpend(all, 'year', INR).amount).toBe(64900 * 12 + 7500 * 12 + 120000);
  });

  it('rounds the total once instead of per subscription', () => {
    const yearlies = [1, 2, 3].map((n) =>
      sub({ id: `y${n}`, amount: 100, billingCycle: 'yearly' }),
    );
    // 3 × 8.33 → 25 (rounding each would give 24)
    expect(recurringSpend(yearlies, 'month', INR).amount).toBe(25);
  });

  it('is zero with no active subscriptions', () => {
    expect(recurringSpend([], 'month', INR).amount).toBe(0);
    expect(recurringSpend([gym], 'month', INR).amount).toBe(0);
  });
});

describe('spendByCategory', () => {
  it('groups active spend by category, largest first, with shares summing to 1', () => {
    const result = spendByCategory(all, 'month', INR);
    expect(result.map((r) => r.category)).toEqual(['entertainment', 'utilities', 'cloud']);
    expect(result[0]).toMatchObject({ amount: 64900 });
    expect(result.reduce((sum, r) => sum + (r.share ?? 0), 0)).toBeCloseTo(1);
    expect(result.some((r) => r.category === 'health')).toBe(false);
  });

  it('returns an empty list when there is nothing to spend', () => {
    expect(spendByCategory([gym], 'month', INR)).toEqual([]);
  });
});

describe('chargesInRange', () => {
  it('sums actual charges in the range, ignoring cancelled subscriptions', () => {
    // Feb 2026: netflix (Feb 7) + icloud (Feb 20); domain renews in June.
    expect(chargesInRange(all, '2026-02-01', '2026-02-28', INR).amount).toBe(64900 + 7500);
    expect(chargesInRange(all, '2026-06-01', '2026-06-30', INR).amount).toBe(64900 + 7500 + 120000);
  });

  it('counts multiple weekly charges', () => {
    const weekly = sub({ id: 'w', amount: 1000, billingCycle: 'weekly', anchorDate: '2026-01-05' });
    expect(chargesInRange([weekly], '2026-02-01', '2026-02-28', INR).amount).toBe(4000);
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

describe('monthlyCharges', () => {
  it('returns one total per calendar month, oldest first, ending with the given month', () => {
    expect(monthlyCharges(all, '2026-03-10', 3, INR)).toEqual([
      { month: '2026-01-01', ...inr(64900 + 7500) },
      { month: '2026-02-01', ...inr(64900 + 7500) },
      { month: '2026-03-01', ...inr(64900 + 7500) },
    ]);
  });

  it('shows yearly charges only in their billing month and nothing before the anchor', () => {
    const totals = monthlyCharges(all, '2026-07-01', 9, INR).map((m) => [m.month, m.amount]);
    expect(totals).toEqual([
      ['2025-11-01', 0],
      ['2025-12-01', 0],
      ['2026-01-01', 72400],
      ['2026-02-01', 72400],
      ['2026-03-01', 72400],
      ['2026-04-01', 72400],
      ['2026-05-01', 72400],
      ['2026-06-01', 72400 + 120000],
      ['2026-07-01', 72400],
    ]);
  });

  it('keeps month-end anchors on the last day of short months (one charge each month)', () => {
    const endOfMonth = sub({ id: 'eom', amount: 1000, anchorDate: '2026-01-31' });
    expect(monthlyCharges([endOfMonth], '2026-04-30', 4, INR).map((m) => m.amount)).toEqual([
      1000, 1000, 1000, 1000,
    ]);
  });

  it('counts 4 or 5 weekly charges per month and ignores cancelled subscriptions', () => {
    const weekly = sub({ id: 'w', amount: 1000, billingCycle: 'weekly', anchorDate: '2026-01-05' });
    // Mondays: Feb 2/9/16/23, Mar 2/9/16/23/30.
    expect(monthlyCharges([weekly, gym], '2026-03-01', 2, INR).map((m) => m.amount)).toEqual([
      4000, 5000,
    ]);
  });

  it('agrees with chargesInRange over the same months', () => {
    const series = monthlyCharges(all, '2026-12-01', 12, INR);
    const sum = series.reduce((total, m) => total + m.amount, 0);
    expect(sum).toBe(chargesInRange(all, '2026-01-01', '2026-12-31', INR).amount);
  });
});

describe('chargesByCategory', () => {
  it('splits actual charges in the range by category, largest first', () => {
    const june = chargesByCategory(all, '2026-06-01', '2026-06-30', INR);
    const total = 120000 + 64900 + 7500;
    expect(june).toEqual([
      { category: 'utilities', ...inr(120000), share: 120000 / total },
      { category: 'entertainment', ...inr(64900), share: 64900 / total },
      { category: 'cloud', ...inr(7500), share: 7500 / total },
    ]);
  });

  it('adds up to chargesInRange, with shares summing to 1', () => {
    const entries = chargesByCategory(all, '2026-01-01', '2026-12-31', INR);
    expect(entries.reduce((sum, e) => sum + e.amount, 0)).toBe(
      chargesInRange(all, '2026-01-01', '2026-12-31', INR).amount,
    );
    expect(entries.reduce((sum, e) => sum + (e.share ?? 0), 0)).toBeCloseTo(1);
  });

  it('leaves out categories without charges and cancelled subscriptions', () => {
    // Feb: no yearly renewal; gym (health) is cancelled.
    expect(chargesByCategory(all, '2026-02-01', '2026-02-28', INR).map((e) => e.category)).toEqual([
      'entertainment',
      'cloud',
    ]);
  });

  it('returns no entries (never NaN shares) when nothing was charged', () => {
    expect(chargesByCategory(all, '2025-12-01', '2025-12-31', INR)).toEqual([]);
    const free = sub({ id: 'free', amount: 0 });
    expect(chargesByCategory([free], '2026-02-01', '2026-02-28', INR)).toEqual([]);
    expect(chargesByCategory([], '2026-02-01', '2026-02-28', INR)).toEqual([]);
  });
});

describe('subscriptions in several currencies', () => {
  const rates: RateTable = { base: 'INR', observedOn: '2026-03-30', rates: { USD: 0.012 } };
  const usd = sub({ id: 'usd', amount: 1000, currency: 'USD', category: 'cloud' });
  const usdYearly = sub({ id: 'usd-y', amount: 1, currency: 'USD', billingCycle: 'yearly' });
  const aed = sub({ id: 'aed', amount: 2000, currency: 'AED', category: 'music' });

  it('converts each currency’s exact total and rounds once', () => {
    // ₹100.00 + US$10.00 (₹833.33…) + US$0.01 a year / 12 (₹0.069…) → ₹933.40
    expect(
      recurringSpend([sub({ id: 'r' }), usd, usdYearly], 'month', { to: 'INR', rates }),
    ).toEqual({ amount: 93340, unconverted: {}, complete: true });
  });

  it('reports what can’t be converted instead of adding it', () => {
    expect(recurringSpend([sub({ id: 'r' }), aed], 'month', { to: 'INR', rates })).toEqual({
      amount: 10000,
      unconverted: { AED: 2000 },
      complete: false,
    });
    expect(chargesInRange([aed], '2026-02-01', '2026-02-28', { to: 'INR', rates })).toEqual({
      amount: 0,
      unconverted: { AED: 2000 },
      complete: false,
    });
  });

  it('gives category shares only when every amount converts', () => {
    const conversion = { to: 'INR' as const, rates };
    const complete = spendByCategory([netflix, usd], 'month', conversion);
    // US$10.00 ≈ ₹833.33 (cloud) ranks above ₹649.00 (entertainment).
    expect(complete.map((e) => [e.category, e.amount])).toEqual([
      ['cloud', 83333],
      ['entertainment', 64900],
    ]);
    expect(complete[0]?.share).toBeCloseTo(83333 / (83333 + 64900));
    expect(complete[1]?.share).toBeCloseTo(64900 / (83333 + 64900));
    const partial = chargesByCategory([netflix, aed], '2026-02-01', '2026-02-28', conversion);
    expect(partial.map((e) => [e.category, e.share, e.complete])).toEqual([
      ['entertainment', null, true],
      ['music', null, false],
    ]);
  });

  it('compares totals only when both are complete', () => {
    const full = { amount: 110, unconverted: {}, complete: true };
    const partial = { amount: 100, unconverted: { USD: 5 }, complete: false };
    expect(totalChange(full, { ...full, amount: 100 })).toBe(10);
    expect(totalChange(full, partial)).toBeNull();
    expect(totalChange(partial, full)).toBeNull();
  });
});

describe('percentChange', () => {
  it('is the rounded change relative to the previous value', () => {
    expect(percentChange(110, 100)).toBe(10);
    expect(percentChange(88, 100)).toBe(-12);
    expect(percentChange(100, 100)).toBe(0);
    expect(percentChange(0, 100)).toBe(-100);
    expect(percentChange(1, 3)).toBe(-67);
    expect(Object.is(percentChange(996, 1000), 0)).toBe(true);
  });

  it('is null when there is nothing to compare against', () => {
    expect(percentChange(500, 0)).toBeNull();
    expect(percentChange(0, 0)).toBeNull();
  });
});
