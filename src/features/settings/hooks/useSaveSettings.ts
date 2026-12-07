import { useCallback } from 'react';
import { Alert } from 'react-native';

import { type AppSettings } from '@/domain/settings/settings';
import { settingsStore } from '@/store/useSettingsStore';

/** Saves setting changes; a failure (nothing changed) is reported in an alert titled `failureTitle`. */
export function useSaveSettings(): (changes: Partial<AppSettings>, failureTitle: string) => void {
  return useCallback((changes, failureTitle) => {
    settingsStore
      .getState()
      .update(changes)
      .catch((error: unknown) =>
        Alert.alert(failureTitle, error instanceof Error ? error.message : 'Please try again.'),
      );
  }, []);
}
