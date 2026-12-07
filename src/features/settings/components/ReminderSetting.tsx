import { useEffect } from 'react';
import { Alert, Linking } from 'react-native';

import { Avatar, Button, type Choice, ListItem, Text } from '@/components/ui';
import { APP_CONFIG } from '@/config/app.config';
import { type ReminderLeadDays } from '@/domain/settings/settings';
import { timeOfDay } from '@/lib/format';
import { useReminderPermission } from '@/notifications/reminderPermission';
import { useSettingsStore } from '@/store/useSettingsStore';

import { useSaveSettings } from '../hooks/useSaveSettings';
import { SettingChoices } from './SettingChoices';

type LeadChoice = 'off' | `${ReminderLeadDays}`;

const OPTIONS: readonly Choice<LeadChoice>[] = [
  { value: 'off', label: 'Off' },
  { value: '0', label: 'On the due date' },
  { value: '1', label: '1 day before' },
  { value: '3', label: '3 days before' },
  { value: '7', label: '7 days before' },
];

const toChoice = (days: ReminderLeadDays | null): LeadChoice => (days === null ? 'off' : `${days}`);
const fromChoice = (choice: LeadChoice): ReminderLeadDays | null =>
  choice === 'off' ? null : (Number(choice) as ReminderLeadDays);

/** Payment reminder lead time (or off), at the fixed reminder time, plus the permission state. */
export function ReminderSetting() {
  const daysBefore = useSettingsStore((s) => s.settings.reminderDaysBefore);
  const save = useSaveSettings();
  const { permission, refresh, request } = useReminderPermission();

  useEffect(() => {
    if (permission === 'unknown') {
      refresh().catch((error: unknown) => console.warn('Could not read permission', error));
    }
  }, [permission, refresh]);

  const turnOn = async () => {
    try {
      await request();
    } catch (error) {
      Alert.alert(
        'Couldn’t turn on notifications',
        error instanceof Error ? error.message : 'Please try again.',
      );
    }
  };

  const on = daysBefore !== null;
  const blocked = permission === 'blocked';
  const needsPermission = on && permission !== 'granted' && permission !== 'unknown';

  return (
    <>
      <ListItem
        divider
        leading={<Avatar icon="notifications-outline" />}
        title="Payment reminders"
        subtitle={on ? `Sent at ${timeOfDay(APP_CONFIG.reminderMinutesOfDay)}` : 'Off'}
      />
      <SettingChoices
        label="Payment reminders"
        options={OPTIONS}
        value={toChoice(daysBefore)}
        onChange={(choice) =>
          save({ reminderDaysBefore: fromChoice(choice) }, 'Couldn’t change reminders')
        }
      >
        {needsPermission ? (
          <>
            <Text variant="caption" tone="secondary">
              {blocked
                ? 'Notifications are blocked for SubTrack. Allow them in system settings to get reminders.'
                : 'Notifications are off for SubTrack, so no reminders are sent.'}
            </Text>
            <Button
              label={blocked ? 'Open settings' : 'Turn on notifications'}
              icon={blocked ? 'settings-outline' : 'notifications-outline'}
              variant="secondary"
              fullWidth
              onPress={blocked ? () => void Linking.openSettings() : turnOn}
            />
          </>
        ) : null}
      </SettingChoices>
    </>
  );
}
