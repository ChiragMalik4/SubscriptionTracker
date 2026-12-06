import { buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import {
  MAX_SCHEDULED_REMINDERS,
  planReminders,
  reminderFor,
  type ReminderMoment,
  type ReminderTiming,
} from './reminders';

const timing: ReminderTiming = { daysBefore: 1, minutesOfDay: 9 * 60 };
const at = (date: string, hour = 8, minute = 0): ReminderMoment => ({
  date,
  minutesOfDay: hour * 60 + minute,
});

// Monthly on the 7th, tracked from 7 Jan: next due 7 Jan until a payment is recorded.
const netflix = buildSubscription({ id: 'n', name: 'Netflix' });

describe('reminderFor', () => {
  it('reminds the configured days before the next due date, at the configured time', () => {
    expect(reminderFor(netflix, [], timing, at('2026-01-01'))).toEqual({
      subscriptionId: 'n',
      subscriptionName: 'Netflix',
      dueDate: '2026-01-07',
      fireOn: '2026-01-06',
      minutesOfDay: 540,
    });
  });

  it('follows the next unpaid occurrence once payments are recorded', () => {
    const payments = [buildPaidPayment({ id: 'p', subscriptionId: 'n', dueDate: '2026-01-07' })];
    expect(reminderFor(netflix, payments, timing, at('2026-01-05'))).toMatchObject({
      dueDate: '2026-02-07',
      fireOn: '2026-02-06',
    });
  });

  it('crosses month and year boundaries and month-end anchors', () => {
    const monthEnd = buildSubscription({
      anchorDate: '2026-01-31',
      paymentsTrackedFrom: '2026-02-28',
    });
    expect(reminderFor(monthEnd, [], timing, at('2026-02-01'))).toMatchObject({
      dueDate: '2026-02-28',
      fireOn: '2026-02-27',
    });
    const newYear = buildSubscription({
      anchorDate: '2026-01-01',
      billingCycle: 'yearly',
      paymentsTrackedFrom: '2027-01-01',
    });
    expect(reminderFor(newYear, [], timing, at('2026-12-01'))).toMatchObject({
      fireOn: '2026-12-31',
    });
  });

  it('supports reminding on the due day itself and several days ahead', () => {
    const now = at('2026-01-01');
    expect(reminderFor(netflix, [], { daysBefore: 0, minutesOfDay: 0 }, now)?.fireOn).toBe(
      '2026-01-07',
    );
    expect(reminderFor(netflix, [], { daysBefore: 3, minutesOfDay: 540 }, now)?.fireOn).toBe(
      '2026-01-04',
    );
  });

  it('never reminds cancelled subscriptions', () => {
    const cancelled = { ...netflix, status: 'cancelled' as const };
    expect(reminderFor(cancelled, [], timing, at('2026-01-01'))).toBeNull();
  });

  it('never reminds overdue payments', () => {
    expect(reminderFor(netflix, [], timing, at('2026-01-08'))).toBeNull();
  });

  it('skips a reminder whose time has passed, even if the payment is not due yet', () => {
    expect(reminderFor(netflix, [], timing, at('2026-01-06', 8, 59))).not.toBeNull();
    expect(reminderFor(netflix, [], timing, at('2026-01-06', 9, 0))).toBeNull();
    expect(reminderFor(netflix, [], timing, at('2026-01-07', 7))).toBeNull(); // due today
  });
});

describe('planReminders', () => {
  it('plans one reminder per active subscription, soonest first', () => {
    const spotify = buildSubscription({
      id: 's',
      name: 'Spotify',
      anchorDate: '2026-01-03',
      paymentsTrackedFrom: '2026-01-03',
    });
    const adobe = buildSubscription({ id: 'a', name: 'Adobe', status: 'cancelled' });
    const plans = planReminders([netflix, spotify, adobe], [], timing, at('2026-01-01'));
    expect(plans.map((p) => [p.subscriptionId, p.fireOn])).toEqual([
      ['s', '2026-01-02'],
      ['n', '2026-01-06'],
    ]);
  });

  it('breaks equal times by name, then id', () => {
    const b2 = buildSubscription({ id: 'b2', name: 'Beta' });
    const b1 = buildSubscription({ id: 'b1', name: 'beta' });
    const alpha = buildSubscription({ id: 'x', name: 'Alpha' });
    const ids = planReminders([b2, alpha, b1], [], timing, at('2026-01-01')).map(
      (p) => p.subscriptionId,
    );
    expect(ids).toEqual(['x', 'b1', 'b2']);
  });

  it('keeps only the soonest reminders up to the cap', () => {
    const many = Array.from({ length: MAX_SCHEDULED_REMINDERS + 5 }, (_, i) =>
      buildSubscription({
        id: `s${i}`,
        name: `Sub ${i}`,
        anchorDate: '2026-01-07',
        billingCycle: i < 5 ? 'weekly' : 'monthly',
        paymentsTrackedFrom: i < 5 ? '2026-01-07' : '2026-02-07',
      }),
    );
    const plans = planReminders(many, [], timing, at('2026-01-01'));
    expect(MAX_SCHEDULED_REMINDERS).toBe(50);
    expect(plans).toHaveLength(50);
    expect(plans.slice(0, 5).every((p) => p.fireOn === '2026-01-06')).toBe(true);
    expect(planReminders(many, [], timing, at('2026-01-01'), 3)).toHaveLength(3);
  });

  it('plans nothing without subscriptions', () => {
    expect(planReminders([], [], timing, at('2026-01-01'))).toEqual([]);
  });
});
