/**
 * Minimal async key-value contract. Repositories depend on this, never on AsyncStorage directly,
 * so the backend can be swapped (SQLite, secure storage, cloud) without touching callers.
 */
export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
