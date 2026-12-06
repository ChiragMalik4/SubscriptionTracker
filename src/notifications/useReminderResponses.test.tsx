import { renderHook } from '@testing-library/react-native';

import { notificationsMock } from '@/test/expoNotificationsMock';

import { REMINDER_KIND } from './reminderRequests';
import { useReminderResponses } from './useReminderResponses';

const reminder = (subscriptionId: string) => ({
  kind: REMINDER_KIND,
  subscriptionId,
  signature: 'sig',
});

beforeEach(() => notificationsMock.reset());

describe('useReminderResponses', () => {
  it('opens the subscription of the reminder that launched the app, once', async () => {
    const open = jest.fn();
    const launch = notificationsMock.setLaunchResponse(reminder('n'));
    await renderHook(() => useReminderResponses(open));

    expect(open).toHaveBeenCalledWith('n');
    // The same launching response delivered again by the listener is ignored.
    notificationsMock.emit(launch);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('clears the launching response so it never re-opens the screen', async () => {
    const open = jest.fn();
    notificationsMock.setLaunchResponse(reminder('n'));
    const first = await renderHook(() => useReminderResponses(open));
    await first.unmount();
    await renderHook(() => useReminderResponses(open));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('opens the subscription for each tap while the app runs', async () => {
    const open = jest.fn();
    await renderHook(() => useReminderResponses(open));

    notificationsMock.tap(reminder('a'));
    notificationsMock.tap(reminder('b'));
    expect(open.mock.calls).toEqual([['a'], ['b']]);
  });

  it('ignores notifications that are not our reminders', async () => {
    const open = jest.fn();
    notificationsMock.setLaunchResponse({ url: '/somewhere' });
    await renderHook(() => useReminderResponses(open));
    notificationsMock.tap({ kind: REMINDER_KIND, subscriptionId: 42 });
    expect(open).not.toHaveBeenCalled();
  });

  it('uses the latest callback and stops listening on unmount', async () => {
    const first = jest.fn();
    const second = jest.fn();
    const hook = await renderHook<void, { open: jest.Mock }>(
      ({ open }) => useReminderResponses(open),
      {
        initialProps: { open: first },
      },
    );
    await hook.rerender({ open: second });
    notificationsMock.tap(reminder('n'));
    expect(second).toHaveBeenCalledWith('n');
    expect(first).not.toHaveBeenCalled();

    await hook.unmount();
    expect(notificationsMock.listenerCount()).toBe(0);
  });
});
