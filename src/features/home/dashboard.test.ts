import { buildSubscription } from '@/test/subscriptionFixtures';

import { buildDashboard, TREND_MONTHS, UPCOMING_LIMIT } from './dashboard';

const netflix = buildSubscription({ id: 'netflix', name: 'Netflix', amount: 64900 }); // monthly, 7th
const domain = buildSubscription({
  id: 'domain',
  name: 'Domain',
  amount: 120000,
  billingCycle: 'yearly',
  anchorDate: '2025-12-20',
});
const gym = buildSubscription({ id: 'gym', name: 'Gym', amount: 50000, status: 'cancelled' });

describe('buildDashboard', () => {
  it('reports normalised spend and the active count, ignoring cancelled subscriptions', () => {
    const dashboard = buildDashboard([netflix, domain, gym], '2026-03-05');
    expect(dashboard.activeCount).toBe(2);
    expect(dashboard.monthlySpend).toBe(64900 + 10000);
    expect(dashboard.yearlySpend).toBe(64900 * 12 + 120000);
  });

  it('compares actual charges of this calendar month with the previous one', () => {
    // Dec 2025: Domain (20th) only → Netflix starts 7 Jan 2026.
    const january = buildDashboard([netflix, domain, gym], '2026-01-02');
    expect(january.thisMonth).toEqual({ month: '2026-01-01', amount: 64900 });
    expect(january.lastMonth).toEqual({ month: '2025-12-01', amount: 120000 });
    expect(january.change).toBe(-46);

    // The whole current month counts, including the charge still due on the 7th.
    const february = buildDashboard([netflix, domain], '2026-02-01');
    expect(february.thisMonth.amount).toBe(64900);
    expect(february.change).toBe(0);
  });

  it('has no change when nothing was charged last month', () => {
    expect(buildDashboard([netflix], '2026-01-10').change).toBeNull();
    expect(buildDashboard([], '2026-01-10').change).toBeNull();
  });

  it('builds a trend of whole months ending with the current month', () => {
    const { trend } = buildDashboard([netflix, domain], '2026-03-31');
    expect(trend).toHaveLength(TREND_MONTHS);
    expect(trend.map((m) => m.month)).toEqual([
      '2025-10-01',
      '2025-11-01',
      '2025-12-01',
      '2026-01-01',
      '2026-02-01',
      '2026-03-01',
    ]);
    expect(trend.map((m) => m.amount)).toEqual([0, 0, 120000, 64900, 64900, 64900]);
  });

  it('lists active renewals in the next 30 days, soonest first, capped', () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      buildSubscription({ id: `s${i}`, name: `S${i}`, anchorDate: `2026-01-${10 + i}` }),
    );
    const { upcoming } = buildDashboard([...many, gym, domain], '2026-03-09');
    expect(upcoming).toHaveLength(UPCOMING_LIMIT);
    expect(upcoming.map((r) => r.daysUntil)).toEqual([1, 2, 3, 4, 5]);
    expect(upcoming.map((r) => r.subscription.id)).not.toContain('gym');
    // Domain renews in December: outside the window.
    expect(upcoming.map((r) => r.subscription.id)).not.toContain('domain');
  });
});
