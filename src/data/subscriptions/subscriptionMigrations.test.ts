import { migrate } from '@/data/persistence/migrate';
import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import {
  createSubscriptionMigrations,
  SUBSCRIPTIONS_DATA_VERSION,
  upgradeV1ToV2,
  upgradeV2ToV3,
  upgradeV3ToV4,
} from './subscriptionMigrations';

/** A v1 record: no `paymentsTrackedFrom`. */
function v1Record(overrides: Record<string, unknown> = {}) {
  const { paymentsTrackedFrom: _omitted, ...record } = buildSubscription();
  return { ...record, ...overrides };
}

describe('subscription migrations', () => {
  it('is at version 4', () => {
    expect(SUBSCRIPTIONS_DATA_VERSION).toBe(4);
  });

  describe('v1 → v2', () => {
    const today = '2026-03-05';

    it('keeps every subscription field and starts an empty payment history', () => {
      const netflix = v1Record({ id: 'n', notes: 'Family plan', status: 'cancelled' });
      const result = upgradeV1ToV2({ version: 1, subscriptions: [netflix] }, today);
      expect(result).toEqual({
        version: 2,
        subscriptions: [{ ...netflix, paymentsTrackedFrom: '2026-03-07' }],
        payments: [],
      });
    });

    it('tracks payments from the next upcoming occurrence, so nothing is overdue', () => {
      const records = [
        v1Record({ id: 'due-today', anchorDate: '2026-01-05' }),
        v1Record({ id: 'month-end', anchorDate: '2026-01-31' }),
        v1Record({ id: 'future', anchorDate: '2026-06-01' }),
        v1Record({ id: 'yearly', anchorDate: '2024-02-29', billingCycle: 'yearly' }),
      ];
      const { subscriptions } = upgradeV1ToV2({ version: 1, subscriptions: records }, today);
      expect(
        subscriptions.map((s) => (s as { paymentsTrackedFrom: string }).paymentsTrackedFrom),
      ).toEqual(['2026-03-05', '2026-03-31', '2026-06-01', '2027-02-28']);
    });

    it('leaves malformed records untouched for the repository to back up', () => {
      const broken = { id: 'x', anchorDate: 'soon', billingCycle: 'monthly' };
      const { subscriptions } = upgradeV1ToV2({ version: 1, subscriptions: [broken, 42] }, today);
      expect(subscriptions).toEqual([broken, 42]);
    });

    it('rejects an envelope without a subscriptions list', () => {
      expect(() => upgradeV1ToV2({ version: 1 }, today)).toThrow();
    });

    it('runs through the migration runner', () => {
      const migrations = createSubscriptionMigrations({ today });
      const result = migrate({ version: 1, subscriptions: [] }, 1, 2, migrations);
      expect(result).toEqual({ version: 2, subscriptions: [], payments: [] });
    });
  });

  describe('v2 → v3', () => {
    const { currency: _s, ...v2Subscription } = buildSubscription({ id: 's', amount: 129900 });
    const { currency: _p, ...v2Payment } = buildPaidPayment({ subscriptionId: 's', amount: 99900 });
    const { currency: _f, ...v2Failed } = buildFailedPayment({ id: 'f', subscriptionId: 's' });

    it('marks every subscription and payment as INR without touching amounts', () => {
      const result = upgradeV2ToV3({
        version: 2,
        subscriptions: [v2Subscription],
        payments: [v2Payment, v2Failed],
      });
      expect(result).toEqual({
        version: 3,
        subscriptions: [{ ...v2Subscription, currency: 'INR' }],
        payments: [
          { ...v2Payment, currency: 'INR' },
          { ...v2Failed, currency: 'INR' },
        ],
      });
    });

    it('leaves records that already name a currency, and malformed ones, as they are', () => {
      const tagged = { ...v2Subscription, currency: 'USD' };
      const result = upgradeV2ToV3({
        version: 2,
        subscriptions: [tagged, 42, null],
        payments: ['x'],
      });
      expect(result.subscriptions).toEqual([tagged, 42, null]);
      expect(result.payments).toEqual(['x']);
    });

    it('rejects an envelope without both record lists', () => {
      expect(() => upgradeV2ToV3({ version: 2, subscriptions: [] })).toThrow();
    });

    it('upgrades v1 data all the way through the runner', () => {
      const migrations = createSubscriptionMigrations({ today: '2026-03-05' });
      const { paymentsTrackedFrom: _t, currency: _c, ...v1 } = buildSubscription({ id: 'old' });
      const result = migrate({ version: 1, subscriptions: [v1] }, 1, 3, migrations);
      expect(result).toEqual({
        version: 3,
        subscriptions: [{ ...v1, paymentsTrackedFrom: '2026-03-07', currency: 'INR' }],
        payments: [],
      });
    });
  });

  describe('v3 → v4', () => {
    const subscription = buildSubscription({ id: 's' });
    const paid = buildPaidPayment({ id: 'p', subscriptionId: 's' });

    it('adds an empty removed-subscription list and keeps every record', () => {
      expect(
        upgradeV3ToV4({ version: 3, subscriptions: [subscription], payments: [paid, 7] }),
      ).toEqual({
        version: 4,
        subscriptions: [subscription],
        payments: [paid, 7],
        removedSubscriptionIds: [],
      });
    });

    it('rejects an envelope without both record lists', () => {
      expect(() => upgradeV3ToV4({ version: 3, payments: [] })).toThrow();
    });

    it('upgrades v1 data all the way to v4 through the runner', () => {
      const migrations = createSubscriptionMigrations({ today: '2026-03-05' });
      const result = migrate(
        { version: 1, subscriptions: [] },
        1,
        SUBSCRIPTIONS_DATA_VERSION,
        migrations,
      );
      expect(result).toEqual({
        version: 4,
        subscriptions: [],
        payments: [],
        removedSubscriptionIds: [],
      });
    });
  });
});
