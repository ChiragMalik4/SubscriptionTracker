import { type BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, View } from 'react-native';

import { iconSize } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { type Theme, useTheme, useThemedStyles } from '@/theme';

/**
 * Bottom tab bar (DESIGN_SPEC.md §7): the selected tab uses the primary accent on a subtle
 * primary-light pill; inactive tabs use the secondary text colour. Respects the bottom inset.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View
      role="tablist"
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, theme.spacing.sm) }]}
    >
      {state.routes.map((route, index) => {
        const descriptor = descriptors[route.key];
        if (!descriptor) return null;
        const { options } = descriptor;
        const focused = index === state.index;
        const color = focused ? theme.colors.primary : theme.colors.textSecondary;
        const label = options.title ?? route.name;

        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        };

        return (
          <Pressable
            key={route.key}
            role="tab"
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
            onPress={onPress}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            style={styles.item}
          >
            <View style={[styles.pill, focused && styles.pillActive]}>
              {options.tabBarIcon?.({ focused, color, size: iconSize.lg })}
              <Text
                variant="caption"
                numberOfLines={1}
                style={{ color }}
                maxFontSizeMultiplier={1.3}
              >
                {label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      paddingTop: theme.spacing.sm,
      paddingHorizontal: theme.spacing.sm,
      backgroundColor: theme.colors.background,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.border,
    },
    item: {
      flex: 1,
      alignItems: 'center',
    },
    pill: {
      alignItems: 'center',
      gap: 2,
      minWidth: 64,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.xs + 2,
      borderRadius: theme.radius.card,
    },
    pillActive: {
      backgroundColor: theme.colors.primaryLight,
    },
  });
