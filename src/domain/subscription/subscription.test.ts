import { buildSubscription } from '@/test/subscriptionFixtures';

import { canRemoveFromList } from './subscription';

describe('canRemoveFromList', () => {
  it('allows only cancelled subscriptions', () => {
    expect(canRemoveFromList(buildSubscription({ status: 'cancelled' }))).toBe(true);
    expect(canRemoveFromList(buildSubscription({ status: 'active' }))).toBe(false);
  });
});
