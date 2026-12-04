import { migrate } from '@/data/persistence/migrate';
import { buildSubscription } from '@/test/subscriptionFixtures';

import {
  createSubscriptionMigrations,
  SUBSCRIPTIONS_DATA_VERSION,
  upgradeV1ToV2,
} from './subscriptionMigrations';

/** A v1 record: no `paymentsTrackedFrom`. */
function v1Record(overrides: Record<string, unknown> = {}) {
  const { paymentsTrackedFrom: _omitted, ...record } = buildSubscription();
  return { ...record, ...overrides };
}

describe('subscription migrations', () => {
  it('is at version 2', () => {
    expect(SUBSCRIPTIONS_DATA_VERSION).toBe(2);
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
});
