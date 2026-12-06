import { useFonts } from 'expo-font';
import { ThemeProvider as NavigationThemeProvider, Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo } from 'react';

import { NavigationBackdrop } from '@/components/navigation/NavigationBackdrop';
import { toNavigationTheme } from '@/components/navigation/navigationTheme';
import { configureNotificationHandler } from '@/notifications/notificationSetup';
import { useReminderResponses } from '@/notifications/useReminderResponses';
import { useReminderSync } from '@/notifications/useReminderSync';
import { useHydrateSubscriptions } from '@/store/useSubscriptionStore';
import { ThemeProvider, useTheme } from '@/theme';
import { appFonts } from '@/theme/fonts';

// Reminders arriving while the app is open still show as a banner.
configureNotificationHandler();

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
  // Start reading saved subscriptions while fonts load.
  useHydrateSubscriptions();
  // Keep scheduled payment reminders in step with the data, including after restarts.
  useReminderSync();

  // Hold the first frame until Inter is ready; on failure fall back to the system font.
  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <ThemeProvider fontsLoaded={fontsLoaded}>
      <RootNavigator />
    </ThemeProvider>
  );
}
