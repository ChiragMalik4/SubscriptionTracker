import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { buildInsights } from './insights';

const today = '2026-03-05';
const netflix = buildSubscription({ id: 'netflix', amount: 64900 }); // 7th, tracked from 7 Jan
const music = buildSubscription({
  id: 'music',
  amount: 11900,
  category: 'music',
  anchorDate: '2026-03-20',
  paymentsTrackedFrom: '2026-03-20',
});
const cancelled = buildSubscription({ id: 'gone', status: 'cancelled' });

const paid = (id: string, paidOn: string, amount: number, category = 'entertainment' as const) =>
  buildPaidPayment({ id, subscriptionId: 'netflix', dueDate: paidOn, paidOn, amount, category });

const payments = [
  paid('oct', '2025-10-02', 50000),
  paid('jan', '2026-01-07', 64900),
  buildPaidPayment({ id: 'cloud', paidOn: '2026-02-03', amount: 13000, category: 'cloud' }),
  paid('feb', '2026-02-07', 64900),
  paid('mar', '2026-03-02', 64900),
  buildFailedPayment({ id: 'fail', attemptedOn: '2026-03-03', amount: 64900 }),
];

describe('buildInsights', () => {
  it('totals successful payments this month to date against the same span last month', () => {
    const insights = buildInsights([netflix], payments, 'month', today);
    expect(insights.current).toEqual({ start: '2026-03-01', end: today });
    expect(insights.previous).toEqual({ start: '2026-02-01', end: '2026-02-05' });
    expect(insights.total).toBe(64900); // the failed attempt never counts
    expect(insights.previousTotal).toBe(13000);
    expect(insights.change).toBe(399);
  });

  it('uses equivalent period-to-date ranges for longer ranges', () => {
    const quarter = buildInsights([netflix], payments, 'quarter', today);
    expect(quarter.current).toEqual({ start: '2026-01-01', end: today });
    expect(quarter.previous).toEqual({ start: '2025-10-01', end: '2025-12-05' });
    expect(quarter.total).toBe(64900 * 3 + 13000);
    expect(quarter.previousTotal).toBe(50000);
  });

  it('breaks the selected range down by the categories payments were recorded with', () => {
    const month = buildInsights([netflix], payments, 'month', today);
    expect(month.categories.map((c) => [c.category, c.amount])).toEqual([['entertainment', 64900]]);

    const quarter = buildInsights([netflix], payments, 'quarter', today);
    expect(quarter.categories.map((c) => c.category)).toEqual(['entertainment', 'cloud']);
    expect(quarter.categories.reduce((sum, c) => sum + c.amount, 0)).toBe(quarter.total);
  });

  it('has no change, categories or NaN when nothing was paid', () => {
    const insights = buildInsights([netflix], [buildFailedPayment()], 'year', today);
    expect(insights.total).toBe(0);
    expect(insights.change).toBeNull();
    expect(insights.categories).toEqual([]);
  });

  it('keeps expected payments separate: next unpaid occurrence per subscription this month', () => {
    // Netflix: latest paid 2 Mar → 7 Mar expected. Music: first due 20 Mar. Cancelled: nothing.
    const { expected, total } = buildInsights(
      [netflix, music, cancelled],
      payments,
      'month',
      today,
    );
    expect(expected).toEqual({
      amount: 64900 + 11900,
      count: 2,
      overdueCount: 0,
      by: '2026-03-31',
    });
    expect(total).toBe(64900);
  });

  it("keeps counting a cancelled subscription's payments as history, with nothing expected", () => {
    const active = buildInsights([netflix], payments, 'quarter', today);
    const afterCancel = buildInsights(
      [{ ...netflix, status: 'cancelled' }],
      payments,
      'quarter',
      today,
    );
    expect(afterCancel.total).toBe(active.total);
    expect(afterCancel.previousTotal).toBe(active.previousTotal);
    expect(afterCancel.categories).toEqual(active.categories);
    expect(afterCancel.chart).toEqual(active.chart);
    expect(afterCancel.expected).toMatchObject({ amount: 0, count: 0 });
  });

  it('counts an overdue occurrence once, not a backlog', () => {
    const { expected } = buildInsights([netflix], [], 'month', today);
    expect(expected).toMatchObject({ amount: 64900, count: 1, overdueCount: 1 });
  });

  it('charts at least six months, the full range for longer ranges, and a 12-month trend', () => {
    expect(buildInsights([], payments, 'month', today).chart).toHaveLength(6);
    const year = buildInsights([], payments, 'year', today);
    expect(year.chart).toHaveLength(12);
    expect(year.trend.at(-1)?.month).toBe('2026-03-01');
    expect(year.chart.reduce((sum, m) => sum + m.amount, 0)).toBe(year.total);
  });
});
