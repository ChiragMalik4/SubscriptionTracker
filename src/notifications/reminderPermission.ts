import * as Notifications from 'expo-notifications';
// Named import: the enum is re-exported in a way eslint-plugin-import's namespace check can't follow.
import { IosAuthorizationStatus } from 'expo-notifications';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

import { setUpReminderChannel } from './notificationSetup';

/**
 * - `unknown`: not read yet.
 * - `undetermined`: never asked; asking shows the OS prompt.
 * - `denied`: refused, but the OS still lets us ask again.
 * - `blocked`: refused for good; only system settings can turn notifications on.
 */
export type ReminderPermission = 'unknown' | 'granted' | 'undetermined' | 'denied' | 'blocked';

type ReminderPermissionState = {
  permission: ReminderPermission;
  /** Re-reads the OS permission (on startup and whenever the app returns to the foreground). */
  refresh(): Promise<ReminderPermission>;
  /** Shows the OS prompt (after making sure the Android channel exists). */
  request(): Promise<ReminderPermission>;
};

function toPermission(status: Notifications.NotificationPermissionsStatus): ReminderPermission {
  if (status.granted) return 'granted';
  if (status.ios?.status === IosAuthorizationStatus.PROVISIONAL) return 'granted';
  if (status.status === 'undetermined') return 'undetermined';
  return status.canAskAgain ? 'denied' : 'blocked';
}

export const reminderPermissionStore = createStore<ReminderPermissionState>()((set) => ({
  permission: 'unknown',
  async refresh() {
    const permission = toPermission(await Notifications.getPermissionsAsync());
    set({ permission });
    return permission;
  },
  async request() {
    await setUpReminderChannel();
    const permission = toPermission(
      await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: false },
      }),
    );
    set({ permission });
    return permission;
  },
}));

export function useReminderPermission(): ReminderPermissionState {
  return useStore(reminderPermissionStore);
}

/**
 * Asks for notification permission only if the user has never been asked (e.g. right after an
 * active subscription is saved). Never re-prompts after a refusal; failures are logged, not thrown.
 */
export async function askForRemindersIfUndetermined(): Promise<void> {
  try {
    const { refresh, request } = reminderPermissionStore.getState();
    if ((await refresh()) === 'undetermined') await request();
  } catch (error) {
    console.warn('Could not request notification permission', error);
  }
}
