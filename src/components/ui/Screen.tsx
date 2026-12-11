import { type ReactNode, type Ref } from 'react';
import {
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from 'react-native';
import { type Edge, SafeAreaView } from 'react-native-safe-area-context';

import { type Theme, useThemedStyles } from '@/theme';

type ScreenProps = {
  children: ReactNode;
  /** Wrap content in a vertical ScrollView (default true). */
  scroll?: boolean;
  /**
   * Safe-area edges to pad. Tab screens use the default (the tab bar owns the bottom);
   * stack screens with a native header use `['left', 'right', 'bottom']`.
   */
  edges?: readonly Edge[];
  /** Keep focused inputs above the keyboard (forms). */
  keyboardAvoiding?: boolean;
  /**
   * Height of anything above this screen in the window (e.g. the native header, from
   * `useHeaderHeight()`), so the keyboard overlap is measured correctly. Only with `keyboardAvoiding`.
   */
  keyboardVerticalOffset?: number;
  /** Ref to the inner ScrollView, e.g. to scroll a focused field into view. */
  scrollRef?: Ref<ScrollViewInstance>;
  /** Layout of the ScrollView viewport (its height shrinks while the keyboard is avoided). */
  onScrollLayout?: (event: LayoutChangeEvent) => void;
};

const TAB_SCREEN_EDGES: readonly Edge[] = ['top', 'left', 'right'];

/**
 * Top-level screen container: theme background, safe areas, horizontal padding and
 * consistent vertical rhythm.
 */
export function Screen({
  children,
  scroll = true,
  edges = TAB_SCREEN_EDGES,
  keyboardAvoiding = false,
  keyboardVerticalOffset = 0,
  scrollRef,
  onScrollLayout,
}: ScreenProps) {
  const styles = useThemedStyles(createStyles);
  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      onLayout={onScrollLayout}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.content, styles.fill]}>{children}</View>
  );

  return (
    <SafeAreaView edges={edges} style={styles.safeArea}>
      {keyboardAvoiding ? (
        // `padding` on both platforms: Expo apps are edge-to-edge on Android, so the window no
        // longer resizes for the keyboard and a view without a behavior stays underneath it.
        <KeyboardAvoidingView
          style={styles.fill}
          behavior="padding"
          keyboardVerticalOffset={keyboardVerticalOffset}
        >
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    content: {
      // Centred and capped on wide windows (tablets, foldables, landscape); full width on phones.
      width: '100%',
      maxWidth: theme.layout.maxContentWidth,
      alignSelf: 'center',
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.lg,
      paddingBottom: theme.spacing.xl,
      gap: theme.spacing.xl,
    },
    fill: {
      flex: 1,
    },
  });
