import { render } from '@testing-library/react-native';
import { type ReactElement } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  TextInput,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '@/theme';

// React Native exposes components through lazy getters: the first *render* that touches
// ScrollView & co. loads (and, with a cold Jest cache, Babel-transforms) their large module
// graphs — measured at ~3 s — inside whichever test renders first, counted against its 5 s
// timeout. Reading them here moves that one-off cost to module load (suite setup, no timeout).
void [ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, TextInput];

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** Renders UI inside the app providers (theme with system fonts, safe area). Test-only. */
export function renderWithProviders(ui: ReactElement) {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider fontsLoaded={false}>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}
