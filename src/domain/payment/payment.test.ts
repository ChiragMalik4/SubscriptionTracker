import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';

import { earliestPaymentDate, isPaid, paymentDate, paymentHistory } from './payment';

describe('payment', () => {
  it('dates a payment by when money moved, and a failure by when it was attempted', () => {
    expect(paymentDate(buildPaidPayment({ paidOn: '2026-02-09' }))).toBe('2026-02-09');
    expect(paymentDate(buildFailedPayment({ attemptedOn: '2026-02-08' }))).toBe('2026-02-08');
    expect(isPaid(buildPaidPayment())).toBe(true);
    expect(isPaid(buildFailedPayment())).toBe(false);
  });

  it("lists one subscription's history, most recent attempt first", () => {
    const history = paymentHistory(
      [
        buildPaidPayment({ id: 'jan', dueDate: '2026-01-07' }),
        buildFailedPayment({ id: 'feb-fail', dueDate: '2026-02-07' }),
        buildPaidPayment({ id: 'feb', dueDate: '2026-02-07', paidOn: '2026-02-09' }),
        buildPaidPayment({ id: 'other', subscriptionId: 'sub-2', dueDate: '2026-03-07' }),
      ],
      'sub-1',
    );
    expect(history.map((p) => p.id)).toEqual(['feb', 'feb-fail', 'jan']);
  });

  it('finds the earliest recorded attempt, paid or failed', () => {
    expect(earliestPaymentDate([])).toBeNull();
    expect(
      earliestPaymentDate([
        buildPaidPayment({ paidOn: '2026-02-09' }),
        buildFailedPayment({ attemptedOn: '2025-11-30' }),
        buildPaidPayment({ dueDate: '2025-11-01', paidOn: '2025-12-01' }),
      ]),
    ).toBe('2025-11-30');
  });
});
