import { type Conversion, type RateTable } from '@/domain/money/exchange';
import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { buildInsights } from './insights';
import { buildMonthHistory, resolveMonth, selectionFor } from './monthHistory';

const INR: Conversion = { to: 'INR', rates: null };
const today = '2026-03-05';
const netflix = buildSubscription({ id: 'netflix', name: 'Netflix', amount: 64900 }); // the 7th
const music = buildSubscription({
  id: 'music',
  name: 'Spotify',
  amount: 11900,
  category: 'music',
  anchorDate: '2026-03-20',
  paymentsTrackedFrom: '2026-03-20',
});

const paid = (id: string, dueDate: string, paidOn: string, amount = 64900) =>
  buildPaidPayment({
    id,
    subscriptionId: 'netflix',
    subscriptionName: 'Netflix',
    dueDate,
    paidOn,
    amount,
  });

const payments = [
  paid('dec', '2025-12-07', '2025-12-07'),
  paid('jan', '2026-01-07', '2026-01-07'),
  // Due in January, paid on 2 Feb: February history.
  paid('jan-late', '2026-01-20', '2026-02-02', 13000),
  paid('feb', '2026-02-07', '2026-02-07'),
  buildFailedPayment({
    id: 'feb-fail',
    subscriptionId: 'netflix',
    dueDate: '2026-02-07',
    attemptedOn: '2026-02-06',
  }),
  paid('mar', '2026-03-02', '2026-03-02'),
];

const build = (selected: string | null, list = payments, subs = [netflix, music], c = INR) =>
  buildMonthHistory(subs, list, selected, today, c);

describe('month selection', () => {
  it('follows the current month by default and never goes past it', () => {
    expect(resolveMonth(null, today)).toBe('2026-03-01');
    expect(resolveMonth('2026-01-15', today)).toBe('2026-01-01');
    expect(resolveMonth('2026-06-01', today)).toBe('2026-03-01');
  });

  it('stores the current month as "follow today", so it rolls over at midnight', () => {
    expect(selectionFor('2026-03-01', today)).toBeNull();
    expect(selectionFor('2026-02-01', today)).toBe('2026-02-01');
    // A month chosen in March stays chosen after the date moves on.
    expect(resolveMonth(selectionFor('2026-02-01', today), '2026-04-01')).toBe('2026-02-01');
    expect(resolveMonth(selectionFor('2026-03-01', today), '2026-04-01')).toBe('2026-04-01');
  });
});

describe('buildMonthHistory', () => {
  it('defaults to the current month to date, exactly like the existing month range', () => {
    const history = build(null);
    const insights = buildInsights([netflix, music], payments, 'month', today, INR);
    expect(history).toMatchObject({ month: '2026-03-01', isCurrent: true, canGoNext: false });
    expect(history.current).toEqual(insights.current);
    expect(history.previous).toEqual(insights.previous);
    expect(history.total).toEqual(insights.total);
    expect(history.previousTotal).toEqual(insights.previousTotal);
    expect(history.change).toBe(insights.change);
    expect(history.categories).toEqual(insights.categories);
    expect(history.expected).toEqual(insights.expected);
  });

  it('shows a past month in full against the whole previous month, with nothing expected', () => {
    const february = build('2026-02-01');
    expect(february).toMatchObject({
      month: '2026-02-01',
      isCurrent: false,
      previousMonth: '2026-01-01',
      nextMonth: '2026-03-01',
      canGoPrevious: true,
      canGoNext: true,
      current: { start: '2026-02-01', end: '2026-02-28' },
      previous: { start: '2026-01-01', end: '2026-01-31' },
      expected: null,
    });
    expect(february.total.amount).toBe(64900 + 13000);
    expect(february.previousTotal.amount).toBe(64900);
    expect(february.change).toBe(20);
  });

  it('lists the records grouped by payment date, never by due date', () => {
    const february = build('2026-02-01');
    expect(february.paid.map((r) => r.payment.id)).toEqual(['feb', 'jan-late']);
    expect(build('2026-01-01').paid.map((r) => r.payment.id)).toEqual(['jan']);
  });

  it('lists failed attempts separately and never counts them', () => {
    const february = build('2026-02-01');
    expect(february.failed.map((r) => r.payment.id)).toEqual(['feb-fail']);
    expect(february.total.amount).toBe(february.paid.reduce((s, r) => s + r.payment.amount, 0));
    expect(february.categories.map((c) => [c.category, c.amount])).toEqual([
      ['entertainment', 64900 + 13000],
    ]);
  });

  it('can go back only to the month of the earliest recorded payment', () => {
    expect(build('2026-01-01').canGoPrevious).toBe(true);
    expect(build('2025-12-01').canGoPrevious).toBe(false);
    // A failed attempt is a record too.
    const withOlderFailure = [
      ...payments,
      buildFailedPayment({ id: 'old', attemptedOn: '2025-10-15' }),
    ];
    expect(build('2025-12-01', withOlderFailure).canGoPrevious).toBe(true);
    expect(build('2025-10-01', withOlderFailure).canGoPrevious).toBe(false);
    expect(build(null, [])).toMatchObject({ canGoPrevious: false, canGoNext: false });
  });

  it('has an empty month with zero totals and no change', () => {
    const november = build('2025-11-01');
    expect(november).toMatchObject({ paid: [], failed: [], categories: [], change: null });
    expect(november.total.amount).toBe(0);
  });

  it('keeps the saved name and category of each payment', () => {
    const renamed = { ...netflix, name: 'Netflix Premium', category: 'productivity' as const };
    const [record] = build('2026-01-01', payments, [renamed]).paid;
    expect(record?.payment).toMatchObject({
      subscriptionName: 'Netflix',
      category: 'entertainment',
    });
    expect(build('2026-01-01', payments, [renamed]).categories[0]?.category).toBe('entertainment');
  });

  it("keeps a cancelled subscription's payments, still linked to it", () => {
    const cancelled = { ...netflix, status: 'cancelled' as const };
    const january = build('2026-01-01', payments, [cancelled]);
    expect(january.paid).toEqual([expect.objectContaining({ subscriptionExists: true })]);
    expect(january.total.amount).toBe(64900);
  });

  it('marks records whose subscription is no longer loaded as not openable', () => {
    const january = build('2026-01-01', payments, [music]);
    expect(january.paid.map((r) => r.subscriptionExists)).toEqual([false]);
    expect(build('2026-02-01', payments, [music]).failed[0]?.subscriptionExists).toBe(false);
  });

  describe('in several currencies', () => {
    const rates: RateTable = { base: 'INR', observedOn: '2026-03-04', rates: { USD: 0.0125 } };
    const usd = buildPaidPayment({
      id: 'usd',
      subscriptionId: 'cloud',
      currency: 'USD',
      category: 'cloud',
      paidOn: '2026-01-10',
      amount: 1000,
    });
    const list = [...payments, usd];

    it('converts each record and the total at the latest rates', () => {
      const january = build('2026-01-01', list, [netflix], { to: 'INR', rates });
      expect(january.total).toEqual({ amount: 64900 + 80000, unconverted: {}, complete: true });
      expect(january.paid.map((r) => [r.payment.id, r.converted])).toEqual([
        ['usd', 80000],
        ['jan', 64900],
      ]);
    });

    it('keeps amounts without a rate out of the total, the change and the shares', () => {
      const january = build('2026-01-01', list);
      expect(january.total).toEqual({ amount: 64900, unconverted: { USD: 1000 }, complete: false });
      expect(january.paid.find((r) => r.payment.id === 'usd')?.converted).toBeNull();
      expect(january.change).toBeNull();
      expect(january.categories.every((c) => c.share === null)).toBe(true);
      expect(build('2026-02-01', list).change).toBeNull(); // compared with a partial January
    });
  });
});
