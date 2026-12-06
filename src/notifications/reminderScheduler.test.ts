import { notificationsMock } from '@/test/expoNotificationsMock';

import { REMINDER_CHANNEL_ID } from './notificationSetup';
import { REMINDER_KIND, type ReminderRequest } from './reminderRequests';
import { expoReminderScheduler, reminderFireDate } from './reminderScheduler';

const request: ReminderRequest = {
  subscriptionId: 'n',
  fireOn: '2026-01-06',
  minutesOfDay: 9 * 60 + 30,
  title: 'Netflix renews tomorrow',
  body: 'Payment due 7 Jan 2026. Tap to view or record it.',
  signature: 'sig',
};

beforeEach(() => notificationsMock.reset());

describe('expoReminderScheduler', () => {
  it('schedules a date trigger at local wall-clock time on the reminder channel', async () => {
    const id = await expoReminderScheduler.schedule(request);

    expect(id).toBe('native-1');
    const [scheduled] = notificationsMock.scheduled();
    expect(scheduled?.content).toEqual({
      title: request.title,
      body: request.body,
      data: { kind: REMINDER_KIND, subscriptionId: 'n', signature: 'sig' },
    });
    expect(scheduled?.trigger).toEqual({
      type: 'date',
      date: new Date(2026, 0, 6, 9, 30),
      channelId: REMINDER_CHANNEL_ID,
    });
  });

  it('lists only our reminders, by native id, and cancels by native id', async () => {
    notificationsMock.addScheduled({ title: 'Someone else', data: { foo: 'bar' } });
    const id = await expoReminderScheduler.schedule(request);

    expect(await expoReminderScheduler.list()).toEqual([
      { id, subscriptionId: 'n', signature: 'sig' },
    ]);
    await expoReminderScheduler.cancel(id);
    expect(await expoReminderScheduler.list()).toEqual([]);
    expect(notificationsMock.scheduled()).toHaveLength(1); // the other one is untouched
  });
});

describe('reminderFireDate', () => {
  it('builds the local date and time', () => {
    expect(reminderFireDate({ fireOn: '2026-12-31', minutesOfDay: 0 })).toEqual(
      new Date(2026, 11, 31, 0, 0),
    );
  });
});
