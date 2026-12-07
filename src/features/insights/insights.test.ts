import { type Conversion, type RateTable } from '@/domain/money/exchange';
import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { buildInsights } from './insights';

const INR: Conversion = { to: 'INR', rates: null };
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
    const insights = buildInsights([netflix], payments, 'month', today, INR);
    expect(insights.current).toEqual({ start: '2026-03-01', end: today });
    expect(insights.previous).toEqual({ start: '2026-02-01', end: '2026-02-05' });
    expect(insights.total.amount).toBe(64900); // the failed attempt never counts
    expect(insights.previousTotal.amount).toBe(13000);
    expect(insights.change).toBe(399);
  });

  it('uses equivalent period-to-date ranges for longer ranges', () => {
    const quarter = buildInsights([netflix], payments, 'quarter', today, INR);
    expect(quarter.current).toEqual({ start: '2026-01-01', end: today });
    expect(quarter.previous).toEqual({ start: '2025-10-01', end: '2025-12-05' });
    expect(quarter.total.amount).toBe(64900 * 3 + 13000);
    expect(quarter.previousTotal.amount).toBe(50000);
  });

  it('breaks the selected range down by the categories payments were recorded with', () => {
    const month = buildInsights([netflix], payments, 'month', today, INR);
    expect(month.categories.map((c) => [c.category, c.amount])).toEqual([['entertainment', 64900]]);

    const quarter = buildInsights([netflix], payments, 'quarter', today, INR);
    expect(quarter.categories.map((c) => c.category)).toEqual(['entertainment', 'cloud']);
    expect(quarter.categories.reduce((sum, c) => sum + c.amount, 0)).toBe(quarter.total.amount);
  });

  it('has no change, categories or NaN when nothing was paid', () => {
    const insights = buildInsights([netflix], [buildFailedPayment()], 'year', today, INR);
    expect(insights.total.amount).toBe(0);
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
      INR,
    );
    expect(expected).toEqual({
      amount: 64900 + 11900,
      unconverted: {},
      complete: true,
      count: 2,
      overdueCount: 0,
      by: '2026-03-31',
    });
    expect(total.amount).toBe(64900);
  });

  it("keeps counting a cancelled subscription's payments as history, with nothing expected", () => {
    const active = buildInsights([netflix], payments, 'quarter', today, INR);
    const afterCancel = buildInsights(
      [{ ...netflix, status: 'cancelled' }],
      payments,
      'quarter',
      today,
      INR,
    );
    expect(afterCancel.total).toEqual(active.total);
    expect(afterCancel.previousTotal).toEqual(active.previousTotal);
    expect(afterCancel.categories).toEqual(active.categories);
    expect(afterCancel.chart).toEqual(active.chart);
    expect(afterCancel.expected).toMatchObject({ amount: 0, count: 0 });
  });

  it('counts an overdue occurrence once, not a backlog', () => {
    const { expected } = buildInsights([netflix], [], 'month', today, INR);
    expect(expected).toMatchObject({ amount: 64900, count: 1, overdueCount: 1 });
  });

  it('charts at least six months, the full range for longer ranges, and a 12-month trend', () => {
    expect(buildInsights([], payments, 'month', today, INR).chart).toHaveLength(6);
    const year = buildInsights([], payments, 'year', today, INR);
    expect(year.chart).toHaveLength(12);
    expect(year.trend.at(-1)?.month).toBe('2026-03-01');
    expect(year.chart.reduce((sum, m) => sum + m.amount, 0)).toBe(year.total.amount);
  });

  describe('in several currencies', () => {
    const rates: RateTable = { base: 'INR', observedOn: '2026-03-04', rates: { USD: 0.0125 } };
    const usd = buildSubscription({ id: 'usd', currency: 'USD', amount: 1000 });
    const aed = buildSubscription({ id: 'aed', currency: 'AED', amount: 2000 });
    const usdPaid = buildPaidPayment({
      id: 'usd-mar',
      subscriptionId: 'usd',
      currency: 'USD',
      paidOn: '2026-03-03',
      amount: 1000,
    });

    it('converts totals and lists amounts without a rate', () => {
      const insights = buildInsights([netflix, usd, aed], [...payments, usdPaid], 'month', today, {
        to: 'INR',
        rates,
      });
      expect(insights.total).toEqual({ amount: 64900 + 80000, unconverted: {}, complete: true });
      expect(insights.change).toBe(Math.round(((144900 - 13000) / 13000) * 100));
      // Expected: Netflix ₹649 + US$10 (₹800) converted; AED 20 has no rate.
      expect(insights.expected).toMatchObject({
        amount: 64900 + 80000,
        unconverted: { AED: 2000 },
        complete: false,
        count: 3,
      });
    });

    it('keeps payments in their own currency when there are no rates', () => {
      const insights = buildInsights([netflix, usd], [...payments, usdPaid], 'month', today, INR);
      expect(insights.total).toEqual({
        amount: 64900,
        unconverted: { USD: 1000 },
        complete: false,
      });
      expect(insights.change).toBeNull();
      expect(insights.categories.map((c) => c.share)).toEqual([null]);
    });
  });
});
