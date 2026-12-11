import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithProviders } from '@/test/render';

import { Screen } from './Screen';
import { Text } from './Text';

// Expose KeyboardAvoidingView's props as a host view so they can be asserted.
jest.mock('react-native/Libraries/Components/Keyboard/KeyboardAvoidingView', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: (props: object) => <View testID="kav" {...props} /> };
});

describe('Screen', () => {
  it('does not wrap ordinary screens in keyboard avoidance', async () => {
    await renderWithProviders(
      <Screen>
        <Text>Content</Text>
      </Screen>,
    );
    expect(screen.getByText('Content')).toBeOnTheScreen();
    expect(screen.queryByTestId('kav')).not.toBeOnTheScreen();
  });

  it('uses padding (Android is edge-to-edge, so the window does not resize) with the given offset', async () => {
    await renderWithProviders(
      <Screen keyboardAvoiding keyboardVerticalOffset={56}>
        <Text>Form</Text>
      </Screen>,
    );
    expect(screen.getByTestId('kav').props).toMatchObject({
      behavior: 'padding',
      keyboardVerticalOffset: 56,
    });
  });

  it.each([true, false])(
    'centres its content and caps its width on wide windows (scroll: %s)',
    async (scroll) => {
      await renderWithProviders(
        <Screen scroll={scroll}>
          <Text>Wide</Text>
        </Screen>,
      );
      const capped = screen.container.queryAll(
        (node) =>
          StyleSheet.flatten(node.props.style ?? node.props.contentContainerStyle)?.maxWidth ===
          720,
      );
      expect(capped.length).toBeGreaterThan(0);
      expect(
        StyleSheet.flatten(capped[0]!.props.style ?? capped[0]!.props.contentContainerStyle),
      ).toMatchObject({
        width: '100%',
        alignSelf: 'center',
      });
    },
  );
});
