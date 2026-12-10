import { buildFailedPayment, buildPaidPayment, buildPaymentDraft } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import {
  checkPayment,
  expectedPayments,
  initialOccurrence,
  nextDueDate,
  payableOccurrences,
} from './paymentSchedule';

// Monthly on the 7th from 7 Jan 2026, tracked from its first occurrence.
const netflix = buildSubscription({ id: 'netflix', name: 'Netflix' });
const paid = (dueDate: string, subscriptionId = 'netflix') =>
  buildPaidPayment({ id: `p-${subscriptionId}-${dueDate}`, subscriptionId, dueDate });

describe('initialOccurrence', () => {
  it('is the latest billing date on or before today', () => {
    expect(initialOccurrence('2026-01-07', 'monthly', '2026-03-05')).toBe('2026-02-07');
    expect(initialOccurrence('2026-01-07', 'monthly', '2026-03-07')).toBe('2026-03-07');
    expect(initialOccurrence('2026-01-31', 'monthly', '2026-03-15')).toBe('2026-02-28');
  });

  it('is the anchor when billing starts in the future', () => {
    expect(initialOccurrence('2026-04-01', 'monthly', '2026-03-05')).toBe('2026-04-01');
  });
});

describe('nextDueDate', () => {
  it('starts at the tracking start when nothing is paid', () => {
    expect(nextDueDate(netflix, [])).toBe('2026-01-07');
    const tracked = buildSubscription({ id: 'netflix', paymentsTrackedFrom: '2026-04-07' });
    expect(nextDueDate(tracked, [])).toBe('2026-04-07');
  });

  it('moves to the occurrence after the latest successful payment', () => {
    expect(nextDueDate(netflix, [paid('2026-01-07')])).toBe('2026-02-07');
    expect(nextDueDate(netflix, [paid('2026-02-07'), paid('2026-01-07')])).toBe('2026-03-07');
  });

  it('ignores failed attempts and other subscriptions', () => {
    const failed = buildFailedPayment({ subscriptionId: 'netflix', dueDate: '2026-02-07' });
    expect(nextDueDate(netflix, [paid('2026-01-07'), failed])).toBe('2026-02-07');
    expect(nextDueDate(netflix, [paid('2026-05-07', 'other')])).toBe('2026-01-07');
  });

  it('forgives missed occurrences once a later one is paid', () => {
    expect(nextDueDate(netflix, [paid('2026-01-07'), paid('2026-03-07')])).toBe('2026-04-07');
  });

  it('never goes back before the tracking start', () => {
    const tracked = buildSubscription({ id: 'netflix', paymentsTrackedFrom: '2026-04-07' });
    expect(nextDueDate(tracked, [paid('2026-01-07')])).toBe('2026-04-07');
  });

  it('keeps month-end anchors on schedule', () => {
    const endOfMonth = buildSubscription({
      id: 'eom',
      anchorDate: '2026-01-31',
      paymentsTrackedFrom: '2026-01-31',
    });
    expect(nextDueDate(endOfMonth, [paid('2026-02-28', 'eom')])).toBe('2026-03-31');
  });

  it('follows the current schedule after the anchor date is edited', () => {
    const moved = buildSubscription({ id: 'netflix', anchorDate: '2026-01-15' });
    // Payment recorded against the old schedule (7 Feb): next is the new schedule's next date.
    expect(nextDueDate(moved, [paid('2026-02-07')])).toBe('2026-02-15');
  });

  it('is null for cancelled subscriptions', () => {
    expect(nextDueDate(buildSubscription({ status: 'cancelled' }), [])).toBeNull();
  });

  it('resumes after the latest payment when a cancelled subscription is reactivated', () => {
    // Paid through February, cancelled, then set back to Active in June: nothing is forgiven
    // automatically, so March is next (and overdue) until a later occurrence is paid.
    const history = [paid('2026-01-07'), paid('2026-02-07')];
    const cancelled = { ...netflix, status: 'cancelled' as const };
    expect(nextDueDate(cancelled, history)).toBeNull();
    const reactivated = { ...cancelled, status: 'active' as const };
    expect(nextDueDate(reactivated, history)).toBe('2026-03-07');
    expect(
      expectedPayments([reactivated], history, '2026-06-10').map((e) => [e.dueDate, e.overdue]),
    ).toEqual([['2026-03-07', true]]);
    expect(nextDueDate(reactivated, [...history, paid('2026-06-07')])).toBe('2026-07-07');
  });
});

describe('expectedPayments', () => {
  const today = '2026-03-05';
  const spotify = buildSubscription({
    id: 'spotify',
    name: 'Spotify',
    anchorDate: '2026-03-10',
    paymentsTrackedFrom: '2026-03-10',
  });
  const dueToday = buildSubscription({
    id: 'today',
    name: 'Today',
    anchorDate: '2026-03-05',
    paymentsTrackedFrom: '2026-03-05',
  });
  const cancelled = buildSubscription({ id: 'gone', status: 'cancelled' });

  it('lists only the next unpaid occurrence per active subscription — no backlog', () => {
    const expected = expectedPayments([spotify, netflix, cancelled, dueToday], [], today);
    expect(expected.map((e) => [e.subscription.id, e.dueDate, e.daysUntil, e.overdue])).toEqual([
      ['netflix', '2026-01-07', -57, true],
      ['today', '2026-03-05', 0, false],
      ['spotify', '2026-03-10', 5, false],
    ]);
  });

  it('agrees with nextDueDate after payments', () => {
    const payments = [paid('2026-01-07'), paid('2026-02-07'), paid('2026-03-07')];
    const [entry] = expectedPayments([netflix], payments, today);
    expect(entry).toMatchObject({ dueDate: nextDueDate(netflix, payments), overdue: false });
    expect(entry?.dueDate).toBe('2026-04-07');
  });

  it('is empty without active subscriptions', () => {
    expect(expectedPayments([], [], today)).toEqual([]);
    expect(expectedPayments([cancelled], [], today)).toEqual([]);
  });
});

describe('payableOccurrences', () => {
  it('runs from the next due date to the current-or-next occurrence', () => {
    expect(payableOccurrences(netflix, [], '2026-03-05')).toEqual([
      '2026-01-07',
      '2026-02-07',
      '2026-03-07',
    ]);
  });

  it('is just the next due date when that is already in the future', () => {
    expect(payableOccurrences(netflix, [paid('2026-03-07')], '2026-03-05')).toEqual(['2026-04-07']);
  });

  it('caps a long backlog to the most recent occurrences', () => {
    const weekly = buildSubscription({
      id: 'w',
      billingCycle: 'weekly',
      anchorDate: '2025-01-06',
      paymentsTrackedFrom: '2025-01-06',
    });
    const options = payableOccurrences(weekly, [], '2026-03-04', 4);
    expect(options).toEqual(['2026-02-16', '2026-02-23', '2026-03-02', '2026-03-09']);
  });

  it('offers nothing for cancelled subscriptions', () => {
    expect(
      payableOccurrences(buildSubscription({ status: 'cancelled' }), [], '2026-03-05'),
    ).toEqual([]);
  });
});

describe('checkPayment', () => {
  const today = '2026-03-05';

  it('accepts a payment for a billing occurrence on or before today', () => {
    expect(
      checkPayment(netflix, [], buildPaymentDraft({ dueDate: '2026-02-07' }), today),
    ).toBeNull();
  });

  it('rejects dates that are not on the billing schedule', () => {
    const draft = buildPaymentDraft({ dueDate: '2026-02-08' });
    expect(checkPayment(netflix, [], draft, today)).toBe('not-a-billing-date');
    expect(checkPayment(netflix, [], buildPaymentDraft({ dueDate: '2025-12-07' }), today)).toBe(
      'not-a-billing-date',
    );
  });

  it('rejects payments and attempts dated in the future', () => {
    expect(checkPayment(netflix, [], buildPaymentDraft({ paidOn: '2026-03-06' }), today)).toBe(
      'future-date',
    );
    const attempt = buildPaymentDraft({ status: 'failed', attemptedOn: '2026-03-06' });
    expect(checkPayment(netflix, [], attempt, today)).toBe('future-date');
  });

  it('rejects a second successful payment for the same occurrence', () => {
    const draft = buildPaymentDraft({ dueDate: '2026-01-07' });
    expect(checkPayment(netflix, [paid('2026-01-07')], draft, today)).toBe('duplicate');
    // Another subscription's payment for the same date is unrelated.
    expect(checkPayment(netflix, [paid('2026-01-07', 'other')], draft, today)).toBeNull();
  });

  it('allows repeated failed attempts and a success after a failure', () => {
    const failed = buildFailedPayment({ subscriptionId: 'netflix', dueDate: '2026-01-07' });
    const retry = buildPaymentDraft({ status: 'failed', attemptedOn: '2026-01-08' });
    expect(checkPayment(netflix, [failed], retry, today)).toBeNull();
    expect(checkPayment(netflix, [failed], buildPaymentDraft(), today)).toBeNull();
  });
});
