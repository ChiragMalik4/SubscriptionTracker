import { StyleSheet } from 'react-native';

import { Avatar, Card, type IconName, Text } from '@/components/ui';
import { type Theme, useThemedStyles } from '@/theme';

type StatCardProps = {
  icon: IconName;
  label: string;
  value: string;
};

export function StatCard({ icon, label, value }: StatCardProps) {
  const styles = useThemedStyles(createStyles);
  return (
    <Card style={styles.card}>
      <Avatar icon={icon} />
      <Text variant="bodySmall" tone="secondary">
        {label}
      </Text>
      <Text variant="h2" tabular numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </Card>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      flex: 1,
      gap: theme.spacing.sm,
    },
  });
