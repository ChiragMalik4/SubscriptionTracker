import { type Conversion, type RateTable } from '@/domain/money/exchange';
import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';

import { monthlyPaid, paidByCategory, paidInRange, paymentsBetween } from './paymentSpending';

const INR: Conversion = { to: 'INR', rates: null };
const inr = (amount: number) => ({ amount, unconverted: {}, complete: true });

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
    expect(paidInRange(payments, '2026-02-01', '2026-02-28', INR)).toEqual(inr(11900 + 64900));
    expect(paidInRange(payments, '2026-01-07', '2026-01-07', INR)).toEqual(inr(64900));
  });

  it('never counts failed attempts', () => {
    expect(paidInRange(payments, '2026-03-01', '2026-03-31', INR)).toEqual(inr(120000));
    expect(paidInRange([buildFailedPayment()], '2026-01-01', '2026-12-31', INR)).toEqual(inr(0));
  });

  it('is 0 without payments', () => {
    expect(paidInRange([], '2026-01-01', '2026-12-31', INR)).toEqual(inr(0));
  });
});

describe('paymentsBetween', () => {
  it('lists successful payments by the date the money moved, never the due date', () => {
    // 'b' was due in January but paid on 2 Feb: it belongs to February only.
    expect(paymentsBetween(payments, '2026-01-01', '2026-01-31').paid.map((p) => p.id)).toEqual([
      'a',
    ]);
    expect(paymentsBetween(payments, '2026-02-01', '2026-02-28').paid.map((p) => p.id)).toEqual([
      'c',
      'b',
    ]);
  });

  it('lists failed attempts separately, by attempt date, and keeps them out of the totals', () => {
    const march = paymentsBetween(payments, '2026-03-01', '2026-03-31');
    expect(march.failed.map((p) => p.id)).toEqual(['d']);
    expect(march.paid.map((p) => p.id)).toEqual(['e']);
    const total = march.paid.reduce((sum, p) => sum + p.amount, 0);
    expect(paidInRange(payments, '2026-03-01', '2026-03-31', INR).amount).toBe(total);
  });

  it('includes both ends of the range, including 29 February', () => {
    const edges = [
      buildPaidPayment({ id: 'first', paidOn: '2024-02-01' }),
      buildPaidPayment({ id: 'leap', paidOn: '2024-02-29' }),
      buildPaidPayment({ id: 'after', paidOn: '2024-03-01' }),
      buildFailedPayment({ id: 'before', attemptedOn: '2024-01-31' }),
      buildFailedPayment({ id: 'last', attemptedOn: '2024-02-29' }),
    ];
    const february = paymentsBetween(edges, '2024-02-01', '2024-02-29');
    expect(february.paid.map((p) => p.id)).toEqual(['leap', 'first']);
    expect(february.failed.map((p) => p.id)).toEqual(['last']);
  });

  it('orders the most recent first, then by due date, then by when recorded', () => {
    const sameDay = [
      buildPaidPayment({ id: 'old', dueDate: '2026-01-01', paidOn: '2026-03-10' }),
      buildPaidPayment({
        id: 'early',
        dueDate: '2026-02-01',
        paidOn: '2026-03-10',
        createdAt: '2026-03-10T08:00:00.000Z',
      }),
      buildPaidPayment({
        id: 'late',
        dueDate: '2026-02-01',
        paidOn: '2026-03-10',
        createdAt: '2026-03-10T09:00:00.000Z',
      }),
      buildPaidPayment({ id: 'newest', paidOn: '2026-03-20' }),
    ];
    expect(paymentsBetween(sameDay, '2026-03-01', '2026-03-31').paid.map((p) => p.id)).toEqual([
      'newest',
      'late',
      'early',
      'old',
    ]);
  });

  it('is empty without records in the range', () => {
    expect(paymentsBetween(payments, '2025-01-01', '2025-12-31')).toEqual({ paid: [], failed: [] });
  });
});

describe('monthlyPaid', () => {
  it('totals successful payments per calendar month, oldest first', () => {
    expect(monthlyPaid(payments, '2026-03-20', 4, INR)).toEqual([
      { month: '2025-12-01', ...inr(0) },
      { month: '2026-01-01', ...inr(64900) },
      { month: '2026-02-01', ...inr(11900 + 64900) },
      { month: '2026-03-01', ...inr(120000) },
    ]);
  });
});

describe('paidByCategory', () => {
  it('groups successful payments by their snapshot category, largest first', () => {
    const total = 64900 * 2 + 11900 + 120000;
    expect(paidByCategory(payments, '2026-01-01', '2026-03-31', INR)).toEqual([
      { category: 'entertainment', ...inr(129800), share: 129800 / total },
      { category: 'utilities', ...inr(120000), share: 120000 / total },
      { category: 'music', ...inr(11900), share: 11900 / total },
    ]);
  });

  it('returns no entries (never NaN shares) when nothing was paid', () => {
    const year = ['2026-01-01', '2026-12-31'] as const;
    expect(paidByCategory([buildFailedPayment()], ...year, INR)).toEqual([]);
    expect(paidByCategory([], ...year, INR)).toEqual([]);
    expect(paidByCategory([buildPaidPayment({ amount: 0 })], ...year, INR)).toEqual([]);
  });
});

describe('payments in several currencies', () => {
  const rates: RateTable = { base: 'INR', observedOn: '2026-03-30', rates: { USD: 0.0125 } };
  const mixed = [
    buildPaidPayment({ id: 'r', amount: 80000, paidOn: '2026-03-02' }),
    buildPaidPayment({ id: 'u', currency: 'USD', amount: 1000, paidOn: '2026-03-03' }),
    buildPaidPayment({
      id: 'g',
      currency: 'GBP',
      amount: 500,
      paidOn: '2026-03-04',
      category: 'music',
    }),
  ];

  it('converts each currency’s subtotal and lists what has no rate', () => {
    // US$10.00 at 0.0125 = ₹800.00; £5.00 has no rate.
    expect(paidInRange(mixed, '2026-03-01', '2026-03-31', { to: 'INR', rates })).toEqual({
      amount: 160000,
      unconverted: { GBP: 500 },
      complete: false,
    });
  });

  it('converts into any display currency through the rates', () => {
    expect(
      paidInRange(mixed.slice(0, 2), '2026-03-01', '2026-03-31', { to: 'USD', rates }).amount,
    ).toBe(2000);
  });

  it('never adds an amount without a rate, even with no rates at all', () => {
    expect(paidInRange(mixed, '2026-03-01', '2026-03-31', INR)).toEqual({
      amount: 80000,
      unconverted: { USD: 1000, GBP: 500 },
      complete: false,
    });
  });

  it('hides category shares while any amount is unconverted', () => {
    const entries = paidByCategory(mixed, '2026-03-01', '2026-03-31', { to: 'INR', rates });
    expect(entries).toEqual([
      { category: 'entertainment', amount: 160000, unconverted: {}, complete: true, share: null },
      {
        category: 'music',
        amount: 0,
        unconverted: { GBP: 500 },
        complete: false,
        share: null,
      },
    ]);
    const converted = paidByCategory(mixed.slice(0, 2), '2026-03-01', '2026-03-31', {
      to: 'INR',
      rates,
    });
    expect(converted).toEqual([{ category: 'entertainment', ...inr(160000), share: 1 }]);
  });
});
