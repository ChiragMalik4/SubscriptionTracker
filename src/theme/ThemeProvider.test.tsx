import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { ThemeProvider } from './ThemeProvider';
import { type ThemePreference } from './theme';
import { useTheme, useThemePreference } from './useTheme';

function Probe() {
  const { scheme } = useTheme();
  const { preference, setPreference } = useThemePreference();
  return (
    <Pressable accessibilityRole="button" onPress={() => setPreference('dark')}>
      <Text>{`${preference}:${scheme}`}</Text>
    </Pressable>
  );
}

describe('ThemeProvider', () => {
  it('follows a controlled preference and reports changes instead of applying them', async () => {
    const onPreferenceChange = jest.fn();
    const ui = (preference: ThemePreference) => (
      <ThemeProvider
        fontsLoaded={false}
        preference={preference}
        onPreferenceChange={onPreferenceChange}
      >
        <Probe />
      </ThemeProvider>
    );
    const view = await render(ui('light'));
    expect(screen.getByText('light:light')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button'));
    expect(onPreferenceChange).toHaveBeenCalledWith('dark');
    expect(screen.getByText('light:light')).toBeOnTheScreen();

    await view.rerender(ui('dark'));
    expect(screen.getByText('dark:dark')).toBeOnTheScreen();
  });

  it('keeps the preference itself when uncontrolled', async () => {
    await render(
      <ThemeProvider fontsLoaded={false}>
        <Probe />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByRole('button'));
    expect(screen.getByText('dark:dark')).toBeOnTheScreen();
  });
});
