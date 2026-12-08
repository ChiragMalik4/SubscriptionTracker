import { useFonts } from 'expo-font';
import {
  type ErrorBoundaryProps,
  ThemeProvider as NavigationThemeProvider,
  Stack,
  useRouter,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo } from 'react';

import { NavigationBackdrop } from '@/components/navigation/NavigationBackdrop';
import { toNavigationTheme } from '@/components/navigation/navigationTheme';
import { ErrorFallbackScreen } from '@/features/errors/screens/ErrorFallbackScreen';
import { configureNotificationHandler } from '@/notifications/notificationSetup';
import { useReminderResponses } from '@/notifications/useReminderResponses';
import { useReminderSync } from '@/notifications/useReminderSync';
import { useExchangeRateSync } from '@/store/useExchangeRateStore';
import { settingsStore, useHydrateSettings, useSettingsStore } from '@/store/useSettingsStore';
import { useHydrateSubscriptions } from '@/store/useSubscriptionStore';
import { ThemeProvider, useTheme } from '@/theme';
import { appFonts } from '@/theme/fonts';

// Keep the native splash until fonts and settings are ready (called once, at module scope, as the
// docs require); `RootLayout` hides it.
SplashScreen.preventAutoHideAsync().catch(() => undefined);

// Reminders arriving while the app is open still show as a banner.
configureNotificationHandler();

/** Root error boundary (Expo Router): any render error below shows a themed fallback with retry. */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <ErrorFallbackScreen {...props} />;
}

function RootNavigator() {
  const theme = useTheme();
  const router = useRouter();
  // Tapping a reminder opens its subscription (pushed over the tabs, so Back returns to them).
  useReminderResponses(
    useCallback(
      (id: string) => router.push({ pathname: '/subscription/[id]', params: { id } }),
      [router],
    ),
  );
  const navigationTheme = useMemo(() => toNavigationTheme(theme), [theme]);
  const h3 = theme.typography.h3;
  return (
    // Navigators read default surface colours (headers, screen content, iOS stack container) from
    // this theme; NavigationBackdrop covers the Android stack container, which ignores it.
    <NavigationThemeProvider value={navigationTheme}>
      <NavigationBackdrop>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.colors.background },
            headerStyle: { backgroundColor: theme.colors.background },
            headerTintColor: theme.colors.textPrimary,
            headerTitleStyle: {
              ...(h3.fontFamily ? { fontFamily: h3.fontFamily } : {}),
              ...(h3.fontWeight ? { fontWeight: h3.fontWeight } : {}),
              ...(h3.fontSize ? { fontSize: h3.fontSize } : {}),
            },
            headerShadowVisible: false,
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="subscription/new"
            options={{ headerShown: true, title: 'Add subscription' }}
          />
          <Stack.Screen
            name="subscription/[id]/index"
            options={{ headerShown: true, title: 'Subscription' }}
          />
          <Stack.Screen
            name="subscription/[id]/edit"
            options={{ headerShown: true, title: 'Edit subscription' }}
          />
          <Stack.Screen
            name="subscription/[id]/payment"
            options={{ headerShown: true, title: 'Record payment' }}
          />
        </Stack>
      </NavigationBackdrop>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(appFonts);
  // Start reading saved settings and subscriptions while fonts load.
  useHydrateSettings();
  useHydrateSubscriptions();
  const settingsStatus = useSettingsStore((s) => s.status);
  const themePreference = useSettingsStore((s) => s.settings.theme);
  // Keep scheduled payment reminders in step with the data, including after restarts.
  useReminderSync();
  // Keep exchange rates for the currencies in use cached and recent (no requests with one currency).
  useExchangeRateSync();

  // Hold the first frame (behind the native splash) until Inter is ready (on failure fall back to
  // the system font) and the saved settings are read, so the first frame already uses the saved
  // theme. Then hide the splash: the effect runs after that frame is committed.
  const settingsRead = settingsStatus === 'ready' || settingsStatus === 'error';
  const ready = (fontsLoaded || Boolean(fontError)) && settingsRead;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) {
    return null;
  }

  return (
    <ThemeProvider
      fontsLoaded={fontsLoaded}
      preference={themePreference}
      onPreferenceChange={(theme) => {
        settingsStore
          .getState()
          .update({ theme })
          .catch((error: unknown) => console.warn('Could not save the theme', error));
      }}
    >
      <RootNavigator />
    </ThemeProvider>
  );
}
