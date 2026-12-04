import AsyncStorage from '@react-native-async-storage/async-storage';

import { type KeyValueStorage } from './keyValueStorage';

/** Device storage backed by AsyncStorage (the only module allowed to import it). */
export const asyncKeyValueStorage: KeyValueStorage = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
};
