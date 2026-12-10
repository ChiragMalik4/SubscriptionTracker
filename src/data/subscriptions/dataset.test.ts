import { buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { checkDataset, describeDatasetProblems, keptRemovedIds } from './dataset';

const netflix = buildSubscription({ id: 'n' });
const history = buildPaidPayment({ id: 'h', subscriptionId: 'removed' });

describe('checkDataset — subscriptions removed from the list', () => {
  it('accepts their payments without the subscription, and drops ids without payments', () => {
    expect(checkDataset([netflix], [history], ['removed', 'empty'])).toEqual({
      ok: true,
      dataset: {
        subscriptions: [netflix],
        payments: [history],
        removedSubscriptionIds: ['removed'],
      },
    });
  });

  it('still rejects payments whose subscription is neither present nor removed', () => {
    expect(checkDataset([netflix], [history], [])).toMatchObject({
      ok: false,
      problems: { orphanPayments: 1, invalidRemovedIds: 0 },
    });
  });

  it('rejects references that are invalid, repeated or still name a subscription', () => {
    expect(checkDataset([netflix], [history], ['removed', 'removed', 'n', '', 3])).toMatchObject({
      ok: false,
      problems: { invalidRemovedIds: 4 },
    });
  });
});

describe('keptRemovedIds', () => {
  it('keeps the ids a payment refers to, in order', () => {
    const other = buildPaidPayment({ id: 'o', subscriptionId: 'a' });
    expect(keptRemovedIds(['b', 'removed', 'a'], [history, other])).toEqual(['removed', 'a']);
  });
});

describe('describeDatasetProblems', () => {
  it('names every kind of problem', () => {
    expect(
      describeDatasetProblems({
        invalidSubscriptions: 1,
        invalidPayments: 2,
        duplicateIds: 0,
        orphanPayments: 1,
        duplicatePaid: 0,
        invalidRemovedIds: 2,
      }),
    ).toBe(
      '1 invalid subscription, 2 invalid payments, 1 payment without its subscription, ' +
        '2 invalid removed-subscription references',
    );
  });
});
