import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { buildDashboard, TREND_MONTHS, UPCOMING_LIMIT } from './dashboard';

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
    const dashboard = buildDashboard([netflix, domain, gym], [], today);
    expect(dashboard.activeCount).toBe(2);
    expect(dashboard.monthlySpend).toBe(64900 + 10000);
    expect(dashboard.yearlySpend).toBe(64900 * 12 + 120000);
  });

  it('compares successful payments this month to date with the same span last month', () => {
    const payments = [
      paid('feb-3', '2026-02-03', 10000),
      paid('feb-7', '2026-02-07', 64900), // after 5 Feb: outside the comparison span
      paid('mar-2', '2026-03-02', 64900),
      buildFailedPayment({ id: 'fail', attemptedOn: '2026-03-01', amount: 99900 }),
    ];
    const dashboard = buildDashboard([netflix], payments, today);
    expect(dashboard.thisMonth).toEqual({ start: '2026-03-01', end: today, amount: 64900 });
    expect(dashboard.lastMonth).toEqual({ start: '2026-02-01', end: '2026-02-05', amount: 10000 });
    expect(dashboard.change).toBe(549);
  });

  it('has no change when nothing was paid in the comparison span', () => {
    expect(buildDashboard([netflix], [], today).change).toBeNull();
    expect(buildDashboard([], [paid('mar', '2026-03-01', 500)], today).change).toBeNull();
  });

  it('builds a trend of successful payments over whole months ending this month', () => {
    const payments = [paid('jan', '2026-01-07', 64900), paid('d', '2025-12-20', 120000, 'domain')];
    const { trend } = buildDashboard([netflix, domain], payments, today);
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
    );

    expect(upcoming).toHaveLength(UPCOMING_LIMIT);
    expect(upcoming[0]).toMatchObject({ dueDate: '2026-01-07', overdue: true });
    expect(upcoming.map((e) => e.subscription.id)).toEqual(['netflix', 's0', 's1', 's2', 's3']);
    expect(overdueCount).toBe(1);
  });

  it('moves a subscription on once its occurrence is paid', () => {
    const payments = [paid('jan', '2026-01-07', 64900), paid('feb', '2026-02-07', 64900)];
    const { upcoming, overdueCount } = buildDashboard([netflix], payments, today);
    expect(upcoming).toEqual([expect.objectContaining({ dueDate: '2026-03-07', daysUntil: 2 })]);
    expect(overdueCount).toBe(0);
  });
});
