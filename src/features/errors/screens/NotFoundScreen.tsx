import { Stack, useCanGoBack, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { type Edge } from 'react-native-safe-area-context';

import { Button, EmptyState, Screen } from '@/components/ui';
import { type Theme, useThemedStyles } from '@/theme';

const FULL_SCREEN_EDGES: readonly Edge[] = ['top', 'left', 'right', 'bottom'];

/**
 * Shown for unknown routes and deep links (`+not-found`). Home is always a safe destination;
 * "Go back" is offered only when there is history to go back to (not on a cold-start link).
 */
export function NotFoundScreen() {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const canGoBack = useCanGoBack();

  return (
    <Screen edges={FULL_SCREEN_EDGES} scroll={false}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.center}>
        <EmptyState
          icon="compass-outline"
          title="Page not found"
          message="This link doesn’t lead anywhere in SubTrack. It may be out of date or mistyped."
          action={{ label: 'Go to Home', onPress: () => router.replace('/') }}
        />
        {canGoBack ? (
          <Button variant="secondary" label="Go back" onPress={() => router.back()} />
        ) : null}
      </View>
    </Screen>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    center: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingBottom: theme.spacing['3xl'],
    },
  });
