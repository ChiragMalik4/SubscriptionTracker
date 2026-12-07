import {
  type Subscription,
  type SubscriptionInput,
} from '@/domain/subscription/subscription.types';

/** Shared test builders. Test-only; never imported by app code. */
export function buildSubscriptionInput(
  overrides: Partial<SubscriptionInput> = {},
): SubscriptionInput {
  return {
    name: 'Netflix',
    amount: 64900,
    currency: 'INR',
    billingCycle: 'monthly',
    anchorDate: '2026-01-07',
    category: 'entertainment',
    status: 'active',
    ...overrides,
  };
}

export function buildSubscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    id: 'sub-1',
    ...buildSubscriptionInput(),
    paymentsTrackedFrom: '2026-01-07',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}
