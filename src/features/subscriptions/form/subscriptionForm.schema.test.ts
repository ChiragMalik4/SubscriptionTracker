import { buildSubscription } from '@/test/subscriptionFixtures';

import {
  createEmptyFormValues,
  type SubscriptionFormValues,
  toFormValues,
  validateSubscriptionForm,
} from './subscriptionForm.schema';

const valid: SubscriptionFormValues = {
  name: '  Netflix ',
  amount: '649',
  currency: 'INR',
  billingCycle: 'monthly',
  anchorDate: '2026-04-07',
  category: 'entertainment',
  status: 'active',
  notes: '',
};

describe('validateSubscriptionForm', () => {
  it('converts valid values into a SubscriptionInput with paise and trimmed text', () => {
    expect(validateSubscriptionForm({ ...valid, amount: '1,499.50', notes: ' Family ' })).toEqual({
      success: true,
      input: {
        name: 'Netflix',
        amount: 149950,
        currency: 'INR',
        billingCycle: 'monthly',
        anchorDate: '2026-04-07',
        category: 'entertainment',
        status: 'active',
        notes: 'Family',
      },
    });
  });

  it.each([
    ['name', { name: '   ' }, 'Enter a name'],
    ['name', { name: 'x'.repeat(81) }, 'Use 80 characters or fewer'],
    ['amount', { amount: '' }, 'Enter an amount'],
    ['amount', { amount: 'abc' }, 'Enter a valid amount, e.g. 649 or 649.50'],
    ['amount', { amount: '12.345' }, 'Enter a valid amount, e.g. 649 or 649.50'],
    ['amount', { amount: '-5' }, 'Enter a valid amount, e.g. 649 or 649.50'],
    ['amount', { amount: '0.00' }, 'Amount must be more than 0'],
    ['anchorDate', { anchorDate: '2026-02-30' }, 'Choose a valid date'],
    ['notes', { notes: 'x'.repeat(501) }, 'Use 500 characters or fewer'],
  ] as const)('reports %s: %p', (field, overrides, message) => {
    const result = validateSubscriptionForm({ ...valid, ...overrides });
    expect(result).toEqual({ success: false, errors: { [field]: message } });
  });

  it('reports one message per invalid field at once', () => {
    const result = validateSubscriptionForm({ ...valid, name: '', amount: 'x' });
    expect(result.success).toBe(false);
    expect(!result.success && Object.keys(result.errors).sort()).toEqual(['amount', 'name']);
  });

  it('rejects values outside the allowed choices', () => {
    const result = validateSubscriptionForm({
      ...valid,
      billingCycle: 'daily' as SubscriptionFormValues['billingCycle'],
    });
    expect(result).toEqual({ success: false, errors: { billingCycle: 'Choose a billing cycle' } });
  });
});

describe('form value helpers', () => {
  it('starts a new form on today with monthly billing in the display currency', () => {
    expect(createEmptyFormValues('2026-04-07', 'USD')).toMatchObject({
      name: '',
      amount: '',
      currency: 'USD',
      billingCycle: 'monthly',
      anchorDate: '2026-04-07',
      status: 'active',
    });
  });

  it('round-trips an existing subscription through the form', () => {
    const subscription = buildSubscription({ amount: 149950, notes: 'Shared' });
    const values = toFormValues(subscription);
    expect(values).toMatchObject({ amount: '1499.50', currency: 'INR', notes: 'Shared' });

    const {
      id: _id,
      paymentsTrackedFrom: _t,
      createdAt: _c,
      updatedAt: _u,
      ...input
    } = subscription;
    expect(validateSubscriptionForm(values)).toEqual({ success: true, input });
  });

  it('uses an empty string for missing notes', () => {
    expect(toFormValues(buildSubscription()).notes).toBe('');
  });
});
