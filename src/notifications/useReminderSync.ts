import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useToday } from '@/lib/hooks/useToday';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

import { setUpReminderChannel } from './notificationSetup';
import { reminderPermissionStore, useReminderPermission } from './reminderPermission';
import { buildReminderRequests } from './reminderRequests';
import { expoReminderScheduler } from './reminderScheduler';
import { createReminderSync } from './syncReminders';

const reminderSync = createReminderSync(expoReminderScheduler);

const warn = (message: string) => (error: unknown) => console.warn(message, error);

/**
 * Keeps scheduled reminders in step with the saved subscriptions and payments (call once, from the
 * root layout). Reconciles whenever the data, the date, the permission or the app's foreground state
 * changes — including after restarts. Without permission our reminders are cleared; before the data
 * has loaded (or when loading failed) the existing schedule is left untouched.
 */
export function useReminderSync(): void {
  const status = useSubscriptionStore((s) => s.status);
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
    if (status !== 'ready' || permission === 'unknown') return;
    const requests =
      permission === 'granted' ? buildReminderRequests(subscriptions, payments, new Date()) : [];
    reminderSync.sync(requests).catch(warn('Could not update payment reminders'));
  }, [status, subscriptions, payments, permission, today, foregrounds]);
}
