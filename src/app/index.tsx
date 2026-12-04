import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { APP_CONFIG } from '@/config/app.config';
import { formatMoney } from '@/domain/money/money';

/**
 * Phase 0 placeholder. Replaced by the tab navigator and dashboard in Phase 1.
 * Renders a formatted INR amount to verify Intl support on the device's JS engine.
 */
export default function HomeScreen() {
  const isDark = useColorScheme() === 'dark';
  const textColor = isDark ? '#F5F5F7' : '#111114';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#111114' : '#FFFFFF' }]}>
      <View style={styles.content}>
        <Text style={[styles.title, { color: textColor }]}>SubTrack</Text>
        <Text style={[styles.subtitle, { color: textColor }]}>Phase 0 · Foundation ready</Text>
        <Text style={[styles.sample, { color: textColor }]}>
          {formatMoney(10000000, APP_CONFIG.currency, APP_CONFIG.locale)}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  title: {
    fontSize: 32,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 16,
    opacity: 0.7,
  },
  sample: {
    fontSize: 20,
    fontVariant: ['tabular-nums'],
    marginTop: 16,
  },
});
