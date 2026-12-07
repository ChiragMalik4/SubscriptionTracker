import { useEffect } from 'react';
import { useStore } from 'zustand';

import { DEFAULT_SETTINGS } from '@/config/app.config';
import { createSettingsRepository } from '@/data/settings/settingsRepository';
import { asyncKeyValueStorage } from '@/data/storage/asyncKeyValueStorage';
import { type CurrencyCode } from '@/domain/money/money';

import { createSettingsStore, type SettingsState } from './settingsStore';

/** The app's settings store, persisted to device storage. */
export const settingsStore = createSettingsStore(
  createSettingsRepository(asyncKeyValueStorage, DEFAULT_SETTINGS),
  DEFAULT_SETTINGS,
);

export function useSettingsStore<T>(selector: (state: SettingsState) => T): T {
  return useStore(settingsStore, selector);
}

/** The display currency. */
export function useCurrency(): CurrencyCode {
  return useSettingsStore((s) => s.settings.currency);
}

/** Loads persisted settings once when the app starts (call from the root layout). */
export function useHydrateSettings(): void {
  useEffect(() => {
    if (settingsStore.getState().status === 'idle') {
      void settingsStore.getState().hydrate();
    }
  }, []);
}
