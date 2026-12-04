import { buildSubscription } from '@/test/subscriptionFixtures';

import { buildInsights, rangePeriods } from './insights';

const netflix = buildSubscription({ id: 'netflix', amount: 64900, category: 'entertainment' });
const drive = buildSubscription({
  id: 'drive',
  amount: 13000,
  billingCycle: 'quarterly',
  anchorDate: '2025-11-30',
  category: 'cloud',
});
const gym = buildSubscription({
  id: 'gym',
  amount: 50000,
  category: 'health',
  status: 'cancelled',
});
const all = [netflix, drive, gym];

describe('rangePeriods', () => {
  it('uses whole calendar months ending with (and including) the current month', () => {
    expect(rangePeriods('month', '2026-03-10')).toEqual({
      current: { start: '2026-03-01', end: '2026-03-31' },
      previous: { start: '2026-02-01', end: '2026-02-28' },
    });
    expect(rangePeriods('quarter', '2026-03-31')).toEqual({
      current: { start: '2026-01-01', end: '2026-03-31' },
      previous: { start: '2025-10-01', end: '2025-12-31' },
    });
    expect(rangePeriods('year', '2026-02-01')).toEqual({
      current: { start: '2025-03-01', end: '2026-02-28' },
      previous: { start: '2024-03-01', end: '2025-02-28' },
    });
  });

  it('keeps leap-year February whole', () => {
    expect(rangePeriods('month', '2024-03-15').previous).toEqual({
      start: '2024-02-01',
      end: '2024-02-29',
    });
  });
});

describe('buildInsights', () => {
  it('totals actual charges for the range and compares with the previous equivalent range', () => {
    // Feb 2026: drive bills on the clamped month-end (28th) + netflix. Jan: netflix only.
    const insights = buildInsights(all, 'month', '2026-02-10');
    expect(insights.total).toBe(64900 + 13000);
    expect(insights.previousTotal).toBe(64900);
    expect(insights.change).toBe(20);
  });

  it('breaks the range down by category, following the selected range', () => {
    const month = buildInsights(all, 'month', '2026-01-15');
    expect(month.categories.map((c) => [c.category, c.amount])).toEqual([['entertainment', 64900]]);

    const quarter = buildInsights(all, 'quarter', '2026-03-15');
    expect(quarter.categories.map((c) => [c.category, c.amount])).toEqual([
      ['entertainment', 3 * 64900],
      ['cloud', 13000],
    ]);
    expect(quarter.categories.reduce((sum, c) => sum + c.amount, 0)).toBe(quarter.total);
  });

  it('has no change and no categories when nothing was charged', () => {
    const insights = buildInsights([gym], 'year', '2026-06-01');
    expect(insights.total).toBe(0);
    expect(insights.change).toBeNull();
    expect(insights.categories).toEqual([]);
  });

  it('charts at least six months, the full range for longer ranges, and a 12-month trend', () => {
    expect(buildInsights(all, 'month', '2026-06-01').chart).toHaveLength(6);
    expect(buildInsights(all, 'quarter', '2026-06-01').chart).toHaveLength(6);
    const year = buildInsights(all, 'year', '2026-06-01');
    expect(year.chart).toHaveLength(12);
    expect(year.trend).toHaveLength(12);
    expect(year.trend.at(-1)?.month).toBe('2026-06-01');
    expect(year.chart.reduce((sum, m) => sum + m.amount, 0)).toBe(year.total);
  });
});
