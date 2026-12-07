import { type Conversion, type RateTable } from '@/domain/money/exchange';
import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { buildDashboard, TREND_MONTHS, UPCOMING_LIMIT } from './dashboard';

const INR: Conversion = { to: 'INR', rates: null };
const inr = (amount: number) => ({ amount, unconverted: {}, complete: true });

// Today is 5 Mar 2026 unless stated.
const today = '2026-03-05';
const netflix = buildSubscription({ id: 'netflix', name: 'Netflix', amount: 64900 }); // 7th
const domain = buildSubscription({
  id: 'domain',
  name: 'Domain',
  amount: 120000,
  billingCycle: 'yearly',
  anchorDate: '2025-12-20',
  paymentsTrackedFrom: '2025-12-20',
});
const gym = buildSubscription({ id: 'gym', name: 'Gym', amount: 50000, status: 'cancelled' });

const paid = (id: string, paidOn: string, amount: number, subscriptionId = 'netflix') =>
  buildPaidPayment({ id, subscriptionId, dueDate: paidOn, paidOn, amount });

describe('buildDashboard', () => {
  it('reports normalised spend and the active count from subscriptions', () => {
    const dashboard = buildDashboard([netflix, domain, gym], [], today, INR);
    expect(dashboard.activeCount).toBe(2);
    expect(dashboard.monthlySpend).toEqual(inr(64900 + 10000));
    expect(dashboard.yearlySpend).toEqual(inr(64900 * 12 + 120000));
  });

  it('compares successful payments this month to date with the same span last month', () => {
    const payments = [
      paid('feb-3', '2026-02-03', 10000),
      paid('feb-7', '2026-02-07', 64900), // after 5 Feb: outside the comparison span
      paid('mar-2', '2026-03-02', 64900),
      buildFailedPayment({ id: 'fail', attemptedOn: '2026-03-01', amount: 99900 }),
    ];
    const dashboard = buildDashboard([netflix], payments, today, INR);
    expect(dashboard.thisMonth).toEqual({ start: '2026-03-01', end: today, ...inr(64900) });
    expect(dashboard.lastMonth).toEqual({ start: '2026-02-01', end: '2026-02-05', ...inr(10000) });
    expect(dashboard.change).toBe(549);
  });

  it('has no change when nothing was paid in the comparison span', () => {
    expect(buildDashboard([netflix], [], today, INR).change).toBeNull();
    expect(buildDashboard([], [paid('mar', '2026-03-01', 500)], today, INR).change).toBeNull();
  });

  it('builds a trend of successful payments over whole months ending this month', () => {
    const payments = [paid('jan', '2026-01-07', 64900), paid('d', '2025-12-20', 120000, 'domain')];
    const { trend } = buildDashboard([netflix, domain], payments, today, INR);
    expect(trend).toHaveLength(TREND_MONTHS);
    expect(trend.map((m) => m.amount)).toEqual([0, 0, 120000, 64900, 0, 0]);
    expect(trend.at(-1)?.month).toBe('2026-03-01');
  });

  it('lists the next unpaid occurrence per subscription, overdue first, within 30 days', () => {
    const many = Array.from({ length: 6 }, (_, i) =>
      buildSubscription({
        id: `s${i}`,
        name: `S${i}`,
        anchorDate: `2026-03-${10 + i}`,
        paymentsTrackedFrom: `2026-03-${10 + i}`,
      }),
    );
    // Netflix is unpaid since 7 Jan (one overdue entry, not three); Domain is due in December.
    const payments = [paid('d', '2025-12-20', 120000, 'domain')];
    const { upcoming, overdueCount } = buildDashboard(
      [...many, netflix, domain, gym],
      payments,
      today,
      INR,
    );

    expect(upcoming).toHaveLength(UPCOMING_LIMIT);
    expect(upcoming[0]).toMatchObject({ dueDate: '2026-01-07', overdue: true });
    expect(upcoming.map((e) => e.subscription.id)).toEqual(['netflix', 's0', 's1', 's2', 's3']);
    expect(overdueCount).toBe(1);
  });

  it('moves a subscription on once its occurrence is paid', () => {
    const payments = [paid('jan', '2026-01-07', 64900), paid('feb', '2026-02-07', 64900)];
    const { upcoming, overdueCount } = buildDashboard([netflix], payments, today, INR);
    expect(upcoming).toEqual([expect.objectContaining({ dueDate: '2026-03-07', daysUntil: 2 })]);
    expect(overdueCount).toBe(0);
  });

  describe('in several currencies', () => {
    const rates: RateTable = { base: 'INR', observedOn: '2026-03-04', rates: { USD: 0.0125 } };
    const usd = buildSubscription({ id: 'usd', name: 'Cloud', currency: 'USD', amount: 1000 });
    const aed = buildSubscription({ id: 'aed', name: 'Gulf', currency: 'AED', amount: 2000 });

    it('converts spend and lists what has no rate', () => {
      const dashboard = buildDashboard([netflix, usd, aed], [], today, { to: 'INR', rates });
      expect(dashboard.monthlySpend).toEqual({
        amount: 64900 + 80000,
        unconverted: { AED: 2000 },
        complete: false,
      });
    });

    it('shows each upcoming price in the display currency when it can', () => {
      const { upcoming } = buildDashboard([usd, aed, netflix], [], today, { to: 'INR', rates });
      // All overdue since 7 Jan, so ordered by name: Cloud, Gulf, Netflix.
      expect(upcoming.map((e) => [e.subscription.id, e.converted])).toEqual([
        ['usd', 80000],
        ['aed', null],
        ['netflix', 64900],
      ]);
    });

    it('has no change while either month’s total is partial', () => {
      const payments = [
        paid('feb', '2026-02-03', 10000),
        buildPaidPayment({ id: 'mar', currency: 'AED', paidOn: '2026-03-02', amount: 500 }),
        paid('mar-2', '2026-03-02', 64900),
      ];
      const dashboard = buildDashboard([netflix], payments, today, { to: 'INR', rates });
      expect(dashboard.thisMonth).toMatchObject({ amount: 64900, unconverted: { AED: 500 } });
      expect(dashboard.change).toBeNull();
    });
  });
});
