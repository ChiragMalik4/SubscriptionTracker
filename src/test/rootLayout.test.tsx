import { act, renderRouter, screen } from 'expo-router/testing-library';
import * as SplashScreen from 'expo-splash-screen';
import { Text } from 'react-native';

import RootLayout, { ErrorBoundary } from '@/app/_layout';
import { DEFAULT_SETTINGS } from '@/config/app.config';
import { settingsStore } from '@/store/useSettingsStore';

// Start-up order of the real root layout: the native splash stays up until fonts and saved
// settings are ready, then the first frame renders and the splash is hidden. (Kept out of
// src/app/, where Expo Router would treat the file as a route.)
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
  hide: jest.fn(),
}));
let mockFonts: [boolean, Error | null] = [false, null];
jest.mock('expo-font', () => ({
  ...jest.requireActual('expo-font'),
  useFonts: () => mockFonts,
  isLoaded: () => false,
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// Hydration and background syncs are covered elsewhere; here the stores are driven directly.
jest.mock('@/store/useSettingsStore', () => ({
  ...jest.requireActual('@/store/useSettingsStore'),
  useHydrateSettings: () => undefined,
}));
jest.mock('@/store/useSubscriptionStore', () => ({
  ...jest.requireActual('@/store/useSubscriptionStore'),
  useHydrateSubscriptions: () => undefined,
}));
jest.mock('@/store/useExchangeRateStore', () => ({
  ...jest.requireActual('@/store/useExchangeRateStore'),
  useExchangeRateSync: () => undefined,
}));
jest.mock('@/notifications/useReminderSync', () => ({ useReminderSync: () => undefined }));
jest.mock('@/notifications/useReminderResponses', () => ({
  useReminderResponses: () => undefined,
}));

// Recorded at import, before `beforeEach` clears mocks: the call must happen at module scope.
const preventedAtImport = jest.mocked(SplashScreen.preventAutoHideAsync).mock.calls.length;
const hide = jest.mocked(SplashScreen.hide);
const initialSettings = settingsStore.getState();

const routes = {
  _layout: { default: RootLayout, ErrorBoundary },
  index: () => <Text>Home content</Text>,
};

let consoleWarn: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  mockFonts = [false, null];
  settingsStore.setState({ ...initialSettings, status: 'loading' });
  // The layout declares stack screens for routes this test doesn't mount.
  consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  consoleWarn.mockRestore();
  settingsStore.setState(initialSettings);
});

/** Settings finish loading (re-renders the layout; fonts are read on that render). */
async function settingsChanged(status: 'loading' | 'ready' | 'error') {
  await act(() => settingsStore.setState({ status, settings: { ...DEFAULT_SETTINGS } }));
}

describe('root layout start-up', () => {
  it('keeps the native splash from hiding on its own (at module scope)', () => {
    expect(preventedAtImport).toBe(1);
  });

  it('keeps the splash while settings load, then renders and hides it once', async () => {
    mockFonts = [true, null];
    await renderRouter(routes, { initialUrl: '/' });
    expect(screen.queryByText('Home content')).not.toBeOnTheScreen();
    expect(hide).not.toHaveBeenCalled();

    await settingsChanged('ready');
    expect(screen.getByText('Home content')).toBeOnTheScreen();
    expect(hide).toHaveBeenCalledTimes(1);

    await act(() => settingsStore.setState({ settings: { ...DEFAULT_SETTINGS, theme: 'dark' } }));
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('keeps the splash while fonts load, even with settings read', async () => {
    settingsStore.setState({ status: 'ready' });
    await renderRouter(routes, { initialUrl: '/' });
    expect(screen.queryByText('Home content')).not.toBeOnTheScreen();
    expect(hide).not.toHaveBeenCalled();
  });

  it('still starts when fonts fail and settings could not be read', async () => {
    mockFonts = [false, new Error('font failed')];
    await renderRouter(routes, { initialUrl: '/' });
    expect(hide).not.toHaveBeenCalled();

    await settingsChanged('error');
    expect(screen.getByText('Home content')).toBeOnTheScreen();
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('hides the splash when the error fallback shows', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const Broken = () => {
      throw new Error('boom');
    };
    await renderRouter({ ...routes, index: Broken }, { initialUrl: '/' });
    mockFonts = [true, null];
    await settingsChanged('ready');

    expect(screen.getByText('Something went wrong')).toBeOnTheScreen();
    expect(hide).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
