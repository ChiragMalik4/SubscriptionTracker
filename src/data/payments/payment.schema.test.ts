import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';

import { assertValidPayment, parsePayment } from './payment.schema';

describe('payment schema', () => {
  it('accepts paid and failed records', () => {
    const paid = buildPaidPayment({ note: 'UPI' });
    const failed = buildFailedPayment();
    expect(parsePayment(paid)).toEqual(paid);
    expect(parsePayment(failed)).toEqual(failed);
  });

  it('trims text, drops unknown keys and empty notes', () => {
    const parsed = parsePayment({
      ...buildPaidPayment(),
      subscriptionName: '  Netflix  ',
      note: '  ',
      extra: true,
    });
    expect(parsed).toEqual(buildPaidPayment());
  });

  it('never gives a failed attempt a payment date', () => {
    const parsed = parsePayment({ ...buildFailedPayment(), paidOn: '2026-01-07' });
    expect(parsed).not.toHaveProperty('paidOn');
    expect(parsed).toHaveProperty('attemptedOn', '2026-01-07');
  });

  it.each([
    ['paid without a payment date', { ...buildPaidPayment(), paidOn: undefined }],
    ['failed without an attempt date', { ...buildFailedPayment(), attemptedOn: undefined }],
    ['unknown status', { ...buildPaidPayment(), status: 'pending' }],
    ['fractional amount', buildPaidPayment({ amount: 649.5 })],
    ['negative amount', buildPaidPayment({ amount: -1 })],
    ['impossible due date', buildPaidPayment({ dueDate: '2026-02-30' })],
    ['missing subscription', buildPaidPayment({ subscriptionId: '' })],
    ['blank name snapshot', buildPaidPayment({ subscriptionName: ' ' })],
    ['unknown category', { ...buildPaidPayment(), category: 'games' }],
    ['bad timestamp', buildPaidPayment({ createdAt: 'yesterday' })],
  ])('rejects %s', (_label, record) => {
    expect(parsePayment(record)).toBeNull();
    expect(() => assertValidPayment(record)).toThrow();
  });
});
