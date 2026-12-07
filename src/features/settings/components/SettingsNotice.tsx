import { StyleSheet } from 'react-native';

import { Card, Text } from '@/components/ui';
import { type SettingsIssue } from '@/store/settingsStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { type Theme, useThemedStyles } from '@/theme';

function describe(issue: SettingsIssue): string {
  switch (issue.kind) {
    case 'newer-version':
      return 'Your settings were saved by a newer version of SubTrack. They’re kept unchanged, and defaults are used here until you update the app.';
    case 'corrupted':
      return 'Your saved settings couldn’t be read, so defaults are used. A copy of the original was kept.';
    case 'invalid-fields':
      return 'Some saved settings couldn’t be read and were reset to their defaults. A copy of the original was kept.';
  }
}

/** Explains settings that couldn't be loaded as saved (nothing is shown when they loaded fine). */
export function SettingsNotice() {
  const styles = useThemedStyles(createStyles);
  const status = useSettingsStore((s) => s.status);
  const issues = useSettingsStore((s) => s.issues);
  const messages =
    status === 'error'
      ? ['Your settings couldn’t be loaded, so defaults are used and changes can’t be saved.']
      : issues.map(describe);
  if (messages.length === 0) return null;
  return (
    <Card style={styles.card}>
      {messages.map((message) => (
        <Text key={message} variant="bodySmall" tone="secondary">
          {message}
        </Text>
      ))}
    </Card>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      gap: theme.spacing.sm,
    },
  });
