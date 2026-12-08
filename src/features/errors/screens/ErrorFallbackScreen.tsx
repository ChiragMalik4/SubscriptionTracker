import { isLoaded } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { type Edge } from 'react-native-safe-area-context';

import { EmptyState, Screen } from '@/components/ui';
import { useSettingsStore } from '@/store/useSettingsStore';
import { type Theme, ThemeProvider, useTheme, useThemedStyles } from '@/theme';
import { appFonts } from '@/theme/fonts';

type ErrorFallbackProps = {
  error: Error;
  /** Clears the error and renders the failed tree again (Expo Router's `retry`). */
  retry: () => Promise<void>;
};

const FULL_SCREEN_EDGES: readonly Edge[] = ['top', 'left', 'right', 'bottom'];

/** Logs a caught render error with its stack, for development diagnostics (Metro, logcat). */
export function logRenderError(error: Error): void {
  console.error('SubTrack: unexpected error caught by the root error boundary', error, error.stack);
}

/**
 * Fallback for the root layout's `ErrorBoundary`. It renders in place of the root layout, so
 * outside its theme provider: it provides its own theme from the saved setting (and Inter when
 * already loaded). Users see a friendly message and "Try again"; the error itself is only logged.
 */
export function ErrorFallbackScreen({ error, retry }: ErrorFallbackProps) {
  const preference = useSettingsStore((s) => s.settings.theme);
  const fontsLoaded = Object.keys(appFonts).every((family) => isLoaded(family));

  useEffect(() => {
    logRenderError(error);
  }, [error]);

  // An error before the app was ready would leave the native splash covering this screen.
  useEffect(() => {
    SplashScreen.hide();
  }, []);

  return (
    <ThemeProvider fontsLoaded={fontsLoaded} preference={preference}>
      <ErrorFallbackContent retry={retry} />
    </ThemeProvider>
  );
}

function ErrorFallbackContent({ retry }: Pick<ErrorFallbackProps, 'retry'>) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <Screen edges={FULL_SCREEN_EDGES} scroll={false}>
      <View style={styles.center}>
        <EmptyState
          tone="danger"
          icon="alert-circle-outline"
          title="Something went wrong"
          message="SubTrack ran into an unexpected problem. Your saved data isn’t affected. Try again, or restart the app if this keeps happening."
          action={{
            label: 'Try again',
            onPress: () => {
              void retry();
            },
          }}
        />
      </View>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
    </Screen>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    center: {
      flex: 1,
      justifyContent: 'center',
      paddingBottom: theme.spacing['3xl'],
    },
  });
