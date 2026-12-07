import { buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import {
  buildReminderRequests,
  parseReminderData,
  REMINDER_KIND,
  reminderData,
  toReminderMoment,
  toReminderRequest,
} from './reminderRequests';

const netflix = buildSubscription({ id: 'n', name: 'Netflix', amount: 64900 }); // due 7 Jan
const DAY_BEFORE = { daysBefore: 1, minutesOfDay: 540 };

describe('buildReminderRequests', () => {
  it('uses the given timing (1 day before at 9:00), with text that never shows the amount', () => {
    const [request] = buildReminderRequests([netflix], [], DAY_BEFORE, new Date(2026, 0, 1, 12, 0));
    expect(request).toMatchObject({
      subscriptionId: 'n',
      fireOn: '2026-01-06',
      minutesOfDay: 540,
      title: 'Netflix renews tomorrow',
      body: 'Payment due 7 Jan 2026. Tap to view or record it.',
    });
    expect(JSON.stringify(request)).not.toMatch(/649/);
  });

  it('follows the lead time, and schedules nothing when reminders are off', () => {
    const now = new Date(2026, 0, 1, 12, 0);
    const [weekBefore] = buildReminderRequests(
      [netflix],
      [],
      { daysBefore: 3, minutesOfDay: 540 },
      now,
    );
    expect(weekBefore).toMatchObject({ fireOn: '2026-01-04', title: 'Netflix renews in 3 days' });
    const [onTheDay] = buildReminderRequests(
      [netflix],
      [],
      { daysBefore: 0, minutesOfDay: 540 },
      now,
    );
    expect(onTheDay).toMatchObject({ fireOn: '2026-01-07', title: 'Netflix renews today' });
    expect(buildReminderRequests([netflix], [], null, now)).toEqual([]);
  });

  it('reads "now" as local wall-clock time, so a passed reminder time is skipped', () => {
    expect(
      buildReminderRequests([netflix], [], DAY_BEFORE, new Date(2026, 0, 6, 8, 59)),
    ).toHaveLength(1);
    expect(
      buildReminderRequests([netflix], [], DAY_BEFORE, new Date(2026, 0, 6, 9, 0)),
    ).toHaveLength(0);
  });

  it('moves to the next occurrence once the due one is paid', () => {
    const paid = buildPaidPayment({ id: 'p', subscriptionId: 'n', dueDate: '2026-01-07' });
    const [request] = buildReminderRequests(
      [netflix],
      [paid],
      DAY_BEFORE,
      new Date(2026, 0, 6, 12, 0),
    );
    expect(request?.fireOn).toBe('2026-02-06');
  });
});

describe('reminder signature', () => {
  const plan = {
    subscriptionId: 'n',
    subscriptionName: 'Netflix',
    dueDate: '2026-01-07',
    fireOn: '2026-01-06',
    minutesOfDay: 540,
  };

  it('is stable for the same reminder and changes with its date, time or text', () => {
    const signature = toReminderRequest(plan).signature;
    expect(toReminderRequest({ ...plan }).signature).toBe(signature);
    expect(toReminderRequest({ ...plan, subscriptionName: 'Netflix HD' }).signature).not.toBe(
      signature,
    );
    expect(toReminderRequest({ ...plan, minutesOfDay: 600 }).signature).not.toBe(signature);
    expect(
      toReminderRequest({ ...plan, dueDate: '2026-02-07', fireOn: '2026-02-06' }).signature,
    ).not.toBe(signature);
  });

  it('describes a same-day reminder as today', () => {
    expect(toReminderRequest({ ...plan, fireOn: '2026-01-07' }).title).toBe('Netflix renews today');
  });
});

describe('reminder data', () => {
  it('round-trips our data and rejects anything else', () => {
    const request = toReminderRequest({
      subscriptionId: 'n',
      subscriptionName: 'Netflix',
      dueDate: '2026-01-07',
      fireOn: '2026-01-06',
      minutesOfDay: 540,
    });
    const data = reminderData(request);
    expect(data).toEqual({
      kind: REMINDER_KIND,
      subscriptionId: 'n',
      signature: request.signature,
    });
    expect(parseReminderData(data)).toEqual(data);
    expect(parseReminderData(undefined)).toBeNull();
    expect(parseReminderData({ kind: 'other', subscriptionId: 'n', signature: 's' })).toBeNull();
    expect(
      parseReminderData({ kind: REMINDER_KIND, subscriptionId: '', signature: 's' }),
    ).toBeNull();
  });
});

describe('toReminderMoment', () => {
  it('takes the local date and minutes since midnight', () => {
    expect(toReminderMoment(new Date(2026, 2, 5, 13, 45))).toEqual({
      date: '2026-03-05',
      minutesOfDay: 825,
    });
  });
});
