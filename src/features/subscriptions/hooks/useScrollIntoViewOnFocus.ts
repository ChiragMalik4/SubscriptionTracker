import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Keyboard, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';

/** Props to spread onto the field's parts (see `useScrollIntoViewOnFocus`). */
export type ScrollIntoViewBindings = {
  /** onLayout of the field's ancestor that is a direct child of the scroll content. */
  onContainerLayout: (event: LayoutChangeEvent) => void;
  /** onLayout of the field's wrapper, relative to that container. */
  onTargetLayout: (event: LayoutChangeEvent) => void;
  onFocus: () => void;
  onBlur: () => void;
};

/**
 * Keeps one input visible above the keyboard: scrolls it near the top of the ScrollView when it
 * gains focus with the keyboard open, or when the keyboard opens while it is focused.
 *
 * On Android the keyboard-avoiding padding is applied only after `keyboardDidShow`, so a scroll at
 * that moment is clamped by the old, taller viewport; the scroll is therefore repeated once the
 * ScrollView reports a smaller height (`onScrollLayout`).
 */
export function useScrollIntoViewOnFocus({ margin }: { margin: number }) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const containerY = useRef(0);
  const targetY = useRef(0);
  const viewportHeight = useRef(0);
  const focused = useRef(false);
  const awaitingViewportShrink = useRef(false);

  const scrollIntoView = useCallback(() => {
    const y = Math.max(0, containerY.current + targetY.current - margin);
    scrollRef.current?.scrollTo({ y, animated: true });
  }, [margin]);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      if (!focused.current) return;
      scrollIntoView();
      awaitingViewportShrink.current = true;
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      awaitingViewportShrink.current = false;
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [scrollIntoView]);

  const onScrollLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { height } = event.nativeEvent.layout;
      if (awaitingViewportShrink.current && height < viewportHeight.current) {
        awaitingViewportShrink.current = false;
        scrollIntoView();
      }
      viewportHeight.current = height;
    },
    [scrollIntoView],
  );

  const bindings = useMemo<ScrollIntoViewBindings>(
    () => ({
      onContainerLayout: (event) => {
        containerY.current = event.nativeEvent.layout.y;
      },
      onTargetLayout: (event) => {
        targetY.current = event.nativeEvent.layout.y;
      },
      onFocus: () => {
        focused.current = true;
        // Keyboard already open (focus moved from another field): the viewport is final.
        if (Keyboard.isVisible()) scrollIntoView();
      },
      onBlur: () => {
        focused.current = false;
        awaitingViewportShrink.current = false;
      },
    }),
    [scrollIntoView],
  );

  return { scrollRef, onScrollLayout, bindings };
}
