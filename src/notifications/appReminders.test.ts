import { notificationsMock } from '@/test/expoNotificationsMock';

import { clearReminderNotifications, reminderSync } from './appReminders';
import { REMINDER_KIND } from './reminderRequests';

const ours = (subscriptionId: string) => ({
  data: { kind: REMINDER_KIND, subscriptionId, signature: 'sig' },
});

beforeEach(() => notificationsMock.reset());

describe('clearReminderNotifications', () => {
  it('cancels scheduled and dismisses delivered reminders, leaving other notifications', async () => {
    notificationsMock.addScheduled(ours('a'));
    notificationsMock.addScheduled(ours('b'));
    const otherScheduled = notificationsMock.addScheduled({ title: 'Other', data: {} });
    notificationsMock.addPresented(ours('a'));
    const otherPresented = notificationsMock.addPresented({ title: 'Other', data: {} });

    await clearReminderNotifications();

    expect(notificationsMock.scheduled().map((r) => r.identifier)).toEqual([otherScheduled]);
    expect(notificationsMock.presented().map((r) => r.identifier)).toEqual([otherPresented]);
  });

  it('shares the app sync, so a later plan is reconciled from the cleared state', async () => {
    notificationsMock.addScheduled(ours('a'));
    await clearReminderNotifications();
    await reminderSync.sync([]);
    expect(notificationsMock.scheduled()).toEqual([]);
  });
});
