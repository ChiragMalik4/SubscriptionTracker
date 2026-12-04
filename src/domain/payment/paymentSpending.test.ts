import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';

import { monthlyPaid, paidByCategory, paidInRange } from './paymentSpending';

const payments = [
  buildPaidPayment({ id: 'a', dueDate: '2026-01-07', amount: 64900 }),
  // Paid late: counts in the month the money moved (February), not the due month.
  buildPaidPayment({
    id: 'b',
    dueDate: '2026-01-20',
    paidOn: '2026-02-02',
    amount: 11900,
    category: 'music',
  }),
  buildPaidPayment({ id: 'c', dueDate: '2026-02-07', amount: 64900 }),
  buildFailedPayment({ id: 'd', dueDate: '2026-03-07', amount: 64900 }),
  buildPaidPayment({ id: 'e', dueDate: '2026-03-15', amount: 120000, category: 'utilities' }),
];

describe('paidInRange', () => {
  it('sums successful payments by the date the money moved, inclusive', () => {
    expect(paidInRange(payments, '2026-02-01', '2026-02-28')).toBe(11900 + 64900);
    expect(paidInRange(payments, '2026-01-07', '2026-01-07')).toBe(64900);
  });

  it('never counts failed attempts', () => {
    expect(paidInRange(payments, '2026-03-01', '2026-03-31')).toBe(120000);
    expect(paidInRange([buildFailedPayment()], '2026-01-01', '2026-12-31')).toBe(0);
  });

  it('is 0 without payments', () => {
    expect(paidInRange([], '2026-01-01', '2026-12-31')).toBe(0);
  });
});

describe('monthlyPaid', () => {
  it('totals successful payments per calendar month, oldest first', () => {
    expect(monthlyPaid(payments, '2026-03-20', 4)).toEqual([
      { month: '2025-12-01', amount: 0 },
      { month: '2026-01-01', amount: 64900 },
      { month: '2026-02-01', amount: 11900 + 64900 },
      { month: '2026-03-01', amount: 120000 },
    ]);
  });
});

describe('paidByCategory', () => {
  it('groups successful payments by their snapshot category, largest first', () => {
    const total = 64900 * 2 + 11900 + 120000;
    expect(paidByCategory(payments, '2026-01-01', '2026-03-31')).toEqual([
      { category: 'entertainment', amount: 129800, share: 129800 / total },
      { category: 'utilities', amount: 120000, share: 120000 / total },
      { category: 'music', amount: 11900, share: 11900 / total },
    ]);
  });

  it('returns no entries (never NaN shares) when nothing was paid', () => {
    expect(paidByCategory([buildFailedPayment()], '2026-01-01', '2026-12-31')).toEqual([]);
    expect(paidByCategory([], '2026-01-01', '2026-12-31')).toEqual([]);
    expect(paidByCategory([buildPaidPayment({ amount: 0 })], '2026-01-01', '2026-12-31')).toEqual(
      [],
    );
  });
});
