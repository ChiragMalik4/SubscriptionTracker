import AsyncStorage from '@react-native-async-storage/async-storage';

import { asyncKeyValueStorage } from './asyncKeyValueStorage';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('asyncKeyValueStorage', () => {
  beforeEach(() => AsyncStorage.clear());

  it('round-trips values through AsyncStorage', async () => {
    await asyncKeyValueStorage.setItem('k', 'v');
    expect(await AsyncStorage.getItem('k')).toBe('v');
    expect(await asyncKeyValueStorage.getItem('k')).toBe('v');
  });

  it('returns null for missing keys and removes keys', async () => {
    expect(await asyncKeyValueStorage.getItem('missing')).toBeNull();
    await asyncKeyValueStorage.setItem('k', 'v');
    await asyncKeyValueStorage.removeItem('k');
    expect(await asyncKeyValueStorage.getItem('k')).toBeNull();
  });
});
