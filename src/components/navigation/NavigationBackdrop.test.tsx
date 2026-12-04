import { fireEvent, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { darkColors, lightColors } from '@/theme/colors';
import { useThemePreference } from '@/theme';
import { renderWithProviders } from '@/test/render';

import { NavigationBackdrop } from './NavigationBackdrop';

function PreferenceSwitch() {
  const { setPreference } = useThemePreference();
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => setPreference('dark')}>
        <Text>Dark</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => setPreference('light')}>
        <Text>Light</Text>
      </Pressable>
    </>
  );
}

const backgroundOf = () =>
  (screen.getByTestId('navigation-backdrop').props.style as object[]).reduce<{
    backgroundColor?: string;
  }>((acc, style) => ({ ...acc, ...style }), {}).backgroundColor;

describe('NavigationBackdrop', () => {
  it('paints the active theme background behind the navigator and follows preference changes', async () => {
    await renderWithProviders(
      <NavigationBackdrop>
        <PreferenceSwitch />
      </NavigationBackdrop>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Dark' }));
    expect(backgroundOf()).toBe(darkColors.background);

    await fireEvent.press(screen.getByRole('button', { name: 'Light' }));
    expect(backgroundOf()).toBe(lightColors.background);
  });

  it('renders its children', async () => {
    await renderWithProviders(
      <NavigationBackdrop>
        <Text>Navigator</Text>
      </NavigationBackdrop>,
    );
    expect(screen.getByText('Navigator')).toBeOnTheScreen();
  });
});
