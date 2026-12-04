import { useHeaderHeight } from 'expo-router/react-navigation';
import { type ComponentProps } from 'react';

import { Screen } from '@/components/ui';
import { useTheme } from '@/theme';

import { useScrollIntoViewOnFocus } from '../hooks/useScrollIntoViewOnFocus';
import { SubscriptionForm } from './SubscriptionForm';

type SubscriptionFormScreenProps = Omit<ComponentProps<typeof SubscriptionForm>, 'notesScroll'>;

/**
 * The add/edit form inside a keyboard-avoiding Screen. The native header's height is passed as
 * the keyboard offset, and the Notes field scrolls into view while typing.
 */
export function SubscriptionFormScreen(props: SubscriptionFormScreenProps) {
  const theme = useTheme();
  const headerHeight = useHeaderHeight();
  const notesScroll = useScrollIntoViewOnFocus({ margin: theme.spacing.lg });

  return (
    <Screen
      edges={['left', 'right', 'bottom']}
      keyboardAvoiding
      keyboardVerticalOffset={headerHeight}
      scrollRef={notesScroll.scrollRef}
      onScrollLayout={notesScroll.onScrollLayout}
    >
      <SubscriptionForm {...props} notesScroll={notesScroll.bindings} />
    </Screen>
  );
}
