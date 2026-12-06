import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { notificationsMock } from '@/test/expoNotificationsMock';

import { REMINDER_CHANNEL_ID } from './notificationSetup';
import { askForRemindersIfUndetermined, reminderPermissionStore } from './reminderPermission';

beforeEach(() => {
  jest.clearAllMocks();
  notificationsMock.reset();
  reminderPermissionStore.setState({ permission: 'unknown' });
});

describe('reminder permission', () => {
  it('maps OS states to granted, undetermined, denied and blocked', async () => {
    const { refresh } = reminderPermissionStore.getState();
    expect(await refresh()).toBe('granted');
    notificationsMock.setPermission('undetermined');
    expect(await refresh()).toBe('undetermined');
    notificationsMock.setPermission('denied', { canAskAgain: true });
    expect(await refresh()).toBe('denied');
    notificationsMock.setPermission('denied', { canAskAgain: false });
    expect(await refresh()).toBe('blocked');
    expect(reminderPermissionStore.getState().permission).toBe('blocked');
  });

  it('treats provisional iOS authorisation as granted', async () => {
    notificationsMock.setIosProvisional();
    expect(await reminderPermissionStore.getState().refresh()).toBe('granted');
  });

  it('creates the Android channel before showing the prompt', async () => {
    const os = Platform.OS;
    Platform.OS = 'android';
    try {
      notificationsMock.setPermission('undetermined', { afterRequest: 'granted' });
      expect(await reminderPermissionStore.getState().request()).toBe('granted');

      expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
        REMINDER_CHANNEL_ID,
        expect.objectContaining({ importance: AndroidImportance.DEFAULT }),
      );
      const channelOrder = jest.mocked(Notifications.setNotificationChannelAsync).mock
        .invocationCallOrder[0]!;
      const requestOrder = jest.mocked(Notifications.requestPermissionsAsync).mock
        .invocationCallOrder[0]!;
      expect(channelOrder).toBeLessThan(requestOrder);
    } finally {
      Platform.OS = os;
    }
  });

  it('asks only when the user has never been asked', async () => {
    notificationsMock.setPermission('undetermined', { afterRequest: 'denied' });
    await askForRemindersIfUndetermined();
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(reminderPermissionStore.getState().permission).toBe('denied');

    await askForRemindersIfUndetermined(); // refused once: never re-prompted automatically
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);

    notificationsMock.setPermission('granted');
    await askForRemindersIfUndetermined();
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('logs instead of throwing when the OS call fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.mocked(Notifications.getPermissionsAsync).mockRejectedValueOnce(new Error('boom'));
    await expect(askForRemindersIfUndetermined()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
