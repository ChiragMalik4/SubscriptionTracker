import { Platform } from 'react-native';

import {
  AndroidImportance,
  setNotificationChannelAsync,
  setNotificationHandler,
} from '@/test/expoNotificationsMock';

import {
  configureNotificationHandler,
  REMINDER_CHANNEL_ID,
  setUpReminderChannel,
} from './notificationSetup';

beforeEach(() => jest.clearAllMocks());

describe('configureNotificationHandler', () => {
  it('shows reminders that arrive while the app is open, with sound and no badge', async () => {
    configureNotificationHandler();
    const [handler] = setNotificationHandler.mock.calls[0] as [
      { handleNotification: () => Promise<unknown> },
    ];
    await expect(handler.handleNotification()).resolves.toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
  });
});

describe('setUpReminderChannel', () => {
  afterEach(() => jest.restoreAllMocks());

  it('creates the payment-reminders channel at default importance on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await setUpReminderChannel();
    expect(setNotificationChannelAsync).toHaveBeenCalledWith(REMINDER_CHANNEL_ID, {
      name: 'Payment reminders',
      description: 'Reminders before subscription payments are due',
      importance: AndroidImportance.DEFAULT,
    });
    expect(REMINDER_CHANNEL_ID).toBe('payment-reminders');
  });

  it('does nothing on iOS (no channels)', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await setUpReminderChannel();
    expect(setNotificationChannelAsync).not.toHaveBeenCalled();
  });
});
