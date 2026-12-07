import { useEffect } from 'react';
import { Alert, Linking, StyleSheet } from 'react-native';

import { Button, Card, Text } from '@/components/ui';
import { APP_CONFIG } from '@/config/app.config';
import { type Payment } from '@/domain/payment/payment.types';
import { reminderFor, type ReminderTiming } from '@/domain/reminder/reminders';
import { reminderTiming } from '@/domain/settings/settings';
import { type Subscription } from '@/domain/subscription/subscription.types';
import { displayDate, timeOfDay } from '@/lib/format';
import { useToday } from '@/lib/hooks/useToday';
import { useReminderPermission } from '@/notifications/reminderPermission';
import { toReminderMoment } from '@/notifications/reminderRequests';
import { useSettingsStore } from '@/store/useSettingsStore';
import { type Theme, useThemedStyles } from '@/theme';

/** "1 day before each payment, at 9:00 am". */
function describeTiming({ daysBefore, minutesOfDay }: ReminderTiming): string {
  const time = timeOfDay(minutesOfDay);
  if (daysBefore === 0) return `on the due date at ${time}`;
  return `${daysBefore} ${daysBefore === 1 ? 'day' : 'days'} before each payment, at ${time}`;
}

/** Reminder state for an active subscription: when it will be reminded, or how to turn reminders on. */
export function ReminderStatus({
  subscription,
  payments,
}: {
  subscription: Subscription;
  payments: readonly Payment[];
}) {
  const styles = useThemedStyles(createStyles);
  const today = useToday();
  const { permission, refresh, request } = useReminderPermission();
  const daysBefore = useSettingsStore((s) => s.settings.reminderDaysBefore);
  const timing = reminderTiming(daysBefore, APP_CONFIG.reminderMinutesOfDay);

  useEffect(() => {
    if (permission === 'unknown') {
      refresh().catch((error: unknown) => console.warn('Could not read permission', error));
    }
  }, [permission, refresh]);

  if (subscription.status !== 'active') return null;

  if (timing === null) {
    return (
      <Card style={styles.card}>
        <Text variant="body">Payment reminders are turned off</Text>
        <Text variant="bodySmall" tone="secondary">
          Turn them on in Settings to get a notification before payments are due.
        </Text>
      </Card>
    );
  }

  if (permission === 'unknown') return null;
  const described = describeTiming(timing);

  const turnOn = async () => {
    try {
      await request();
    } catch (error) {
      Alert.alert(
        'Couldn’t turn on reminders',
        error instanceof Error ? error.message : 'Please try again.',
      );
    }
  };

  if (permission === 'granted') {
    // `today` (re-read at midnight and on foreground) with the current time of day.
    const now = { ...toReminderMoment(new Date()), date: today };
    const reminder = reminderFor(subscription, payments, timing, now);
    return (
      <Card style={styles.card}>
        <Text variant="body">
          {reminder
            ? `Reminder on ${displayDate(reminder.fireOn)} at ${timeOfDay(reminder.minutesOfDay)}`
            : 'No reminder for this payment'}
        </Text>
        <Text variant="bodySmall" tone="secondary">
          {reminder
            ? `Sent ${described}.`
            : `Reminders are sent ${described}, only for payments that aren’t overdue.`}
        </Text>
      </Card>
    );
  }

  const blocked = permission === 'blocked';
  return (
    <Card style={styles.card}>
      <Text variant="body">{blocked ? 'Notifications are blocked' : 'Reminders are off'}</Text>
      <Text variant="bodySmall" tone="secondary">
        {blocked
          ? 'Allow notifications for SubTrack in system settings to get payment reminders.'
          : `Get a notification ${described}.`}
      </Text>
      <Button
        label={blocked ? 'Open settings' : 'Turn on reminders'}
        icon={blocked ? 'settings-outline' : 'notifications-outline'}
        variant="secondary"
        fullWidth
        onPress={blocked ? () => void Linking.openSettings() : turnOn}
      />
    </Card>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      gap: theme.spacing.sm,
    },
  });
