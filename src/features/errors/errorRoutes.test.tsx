import { router, Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import NotFoundRoute from '@/app/+not-found';
import { ErrorBoundary } from '@/app/_layout';
import { ThemeProvider } from '@/theme';

// The real root `ErrorBoundary` and `+not-found` route, mounted by Expo Router itself around a
// minimal layout (the real root layout's fonts, hydration and syncs are not under test here).
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

let failing = true;

function FlakyScreen() {
  if (failing) throw new Error('internal detail: cannot read property of undefined');
  return <Text>Home content</Text>;
}

function Layout() {
  return (
    <ThemeProvider fontsLoaded={false}>
      <Stack screenOptions={{ headerShown: false }} />
    </ThemeProvider>
  );
}

const routes = {
  _layout: { default: Layout, ErrorBoundary },
  index: FlakyScreen,
  '+not-found': NotFoundRoute,
};

let consoleError: jest.SpyInstance;

beforeEach(() => {
  failing = true;
  // React and our boundary both log the caught error; keep the test output clean.
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  consoleError.mockRestore();
});

describe('root error boundary', () => {
  it('shows a friendly fallback without technical details', async () => {
    await renderRouter(routes, { initialUrl: '/' });

    expect(screen.getByText('Something went wrong')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    expect(screen.queryByText(/internal detail/)).not.toBeOnTheScreen();
    expect(screen.queryByText(/undefined/)).not.toBeOnTheScreen();
  });

  it('logs the error and its stack for diagnostics', async () => {
    await renderRouter(routes, { initialUrl: '/' });

    const call = consoleError.mock.calls.find(([message]) =>
      String(message).includes('root error boundary'),
    );
    expect(call).toBeDefined();
    const [, error, stack] = call ?? [];
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('internal detail');
    expect(stack).toBe((error as Error).stack);
  });

  it('recovers with "Try again" once the problem is gone', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    expect(screen.getByText('Something went wrong')).toBeOnTheScreen();

    failing = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByText('Home content')).toBeOnTheScreen();
    expect(screen.queryByText('Something went wrong')).not.toBeOnTheScreen();
  });

  it('shows the fallback again if retrying fails again', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByText('Something went wrong')).toBeOnTheScreen();
    expect(screen.queryByText('Home content')).not.toBeOnTheScreen();
  });
});

describe('+not-found route', () => {
  beforeEach(() => {
    failing = false;
  });

  it('handles an unknown deep link and leads to Home', async () => {
    await renderRouter(routes, { initialUrl: '/does/not/exist' });

    expect(screen.getByText('Page not found')).toBeOnTheScreen();
    // A cold-start link has no history: Home is the only way out.
    expect(screen.queryByRole('button', { name: 'Go back' })).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Go to Home' }));

    expect(screen).toHavePathname('/');
    expect(screen.getByText('Home content')).toBeOnTheScreen();
  });

  it('offers "Go back" when reached from inside the app', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    // An href outside the typed routes, as a stale in-app link would be.
    await act(() => router.push('/nowhere' as never));

    expect(screen.getByText('Page not found')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));

    expect(screen).toHavePathname('/');
  });
});
