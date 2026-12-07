import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { APP_CONFIG } from '@/config/app.config';
import { reminderTiming } from '@/domain/settings/settings';
import { useToday } from '@/lib/hooks/useToday';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

import { reminderSync } from './appReminders';
import { setUpReminderChannel } from './notificationSetup';
import { reminderPermissionStore, useReminderPermission } from './reminderPermission';
import { buildReminderRequests } from './reminderRequests';

const warn = (message: string) => (error: unknown) => console.warn(message, error);

/**
 * Keeps scheduled reminders in step with the saved subscriptions, payments and reminder setting
 * (call once, from the root layout). Reconciles whenever the data, the lead time, the date, the
 * permission or the app's foreground state changes — including after restarts. Without permission,
 * or with reminders turned off, our reminders are cleared; before the data and the settings have
 * loaded (or when loading either failed) the existing schedule is left untouched.
 */
export function useReminderSync(): void {
  const status = useSubscriptionStore((s) => s.status);
  const settingsStatus = useSettingsStore((s) => s.status);
  const daysBefore = useSettingsStore((s) => s.settings.reminderDaysBefore);
  const subscriptions = useSubscriptionStore((s) => s.subscriptions);
  const payments = useSubscriptionStore((s) => s.payments);
  const { permission } = useReminderPermission();
  const today = useToday();
  // Bumped on every return to the foreground, so reminders whose time has passed drop out.
  const [foregrounds, setForegrounds] = useState(0);

  useEffect(() => {
    const refresh = () =>
      void reminderPermissionStore
        .getState()
        .refresh()
        .catch(warn('Could not read notification permission'));
    void setUpReminderChannel().catch(warn('Could not create the reminder channel')).then(refresh);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      refresh();
      setForegrounds((n) => n + 1);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (status !== 'ready' || settingsStatus !== 'ready' || permission === 'unknown') return;
    const timing = reminderTiming(daysBefore, APP_CONFIG.reminderMinutesOfDay);
    const requests =
      permission === 'granted'
        ? buildReminderRequests(subscriptions, payments, timing, new Date())
        : [];
    reminderSync.sync(requests).catch(warn('Could not update payment reminders'));
  }, [status, settingsStatus, daysBefore, subscriptions, payments, permission, today, foregrounds]);
}
