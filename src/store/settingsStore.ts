import { createStore, type StoreApi } from 'zustand/vanilla';

import { type RecoveryCopy } from '@/data/persistence/recoveryCopy';
import { type SettingsIssue, type SettingsRepository } from '@/data/settings/settingsRepository';
import { type AppSettings } from '@/domain/settings/settings';

import { type LoadStatus } from './subscriptionStore';

export { type SettingsIssue } from '@/data/settings/settingsRepository';
export { type RecoveryCopy } from '@/data/persistence/recoveryCopy';

export type SettingsState = {
  /** Current settings: the defaults until loaded (and whenever stored ones can't be used). */
  settings: AppSettings;
  status: LoadStatus;
  /** Problems found while loading (damaged settings backed up, newer-version settings kept). */
  issues: SettingsIssue[];
  /** False when changes can't be saved (newer-version settings stored, or loading failed). */
  writable: boolean;
  /** Last load or save failure, for display. */
  error: string | null;

  /** Loads from the repository. Concurrent calls share one request. */
  hydrate(): Promise<void>;
  /**
   * Persists the changes, then applies them; rejects (and sets `error`) on failure, and when the
   * stored settings weren't loaded (`writable` false). Updates run one at a time.
   */
  update(changes: Partial<AppSettings>): Promise<AppSettings>;
  /**
   * Replaces all settings (import). Resolves with an undo that restores the previous stored and
   * in-memory settings.
   */
  replace(settings: AppSettings): Promise<() => Promise<void>>;
  /** Deletes the stored settings; memory returns to the defaults (or, on failure, what is left). */
  clear(): Promise<void>;
  /** Recovery copies of settings on the device (for export disclosures). */
  recoveryCopies(): Promise<RecoveryCopy[]>;
};

export type SettingsStore = StoreApi<SettingsState>;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function createSettingsStore(
  repository: SettingsRepository,
  defaults: AppSettings,
): SettingsStore {
  let pendingHydration: Promise<void> | null = null;
  let updates: Promise<unknown> = Promise.resolve();

  return createStore<SettingsState>()((set, get) => {
    async function run<T>(action: () => Promise<T>): Promise<T> {
      try {
        const result = await action();
        set({ error: null });
        return result;
      } catch (error) {
        set({ error: messageOf(error) });
        throw error;
      }
    }

    return {
      settings: { ...defaults },
      status: 'idle',
      issues: [],
      writable: false,
      error: null,

      hydrate() {
        pendingHydration ??= (async () => {
          set({ status: 'loading', error: null });
          try {
            const { settings, issues, writable } = await repository.load();
            set({ settings, issues, writable, status: 'ready' });
          } catch (error) {
            // Unknown stored state: use defaults in memory but never overwrite storage.
            set({
              settings: { ...defaults },
              writable: false,
              status: 'error',
              error: messageOf(error),
            });
          } finally {
            pendingHydration = null;
          }
        })();
        return pendingHydration;
      },

      update: (changes) => {
        const task = () =>
          run(async () => {
            const { status, writable, settings } = get();
            // Memory holds defaults until stored settings are loaded: saving them would overwrite
            // the user's real settings (newer-version settings are refused by the repository too).
            if (!writable) {
              throw new Error(
                status === 'error'
                  ? 'Your settings couldn’t be loaded, so changes can’t be saved.'
                  : status === 'ready'
                    ? 'These settings were saved by a newer version of SubTrack and can’t be changed here.'
                    : 'Settings are still loading.',
              );
            }
            const saved = await repository.save({ ...settings, ...changes });
            set({ settings: saved, issues: [] });
            return saved;
          });
        // One at a time, each merging into the latest saved settings, so quick changes to
        // different settings never undo each other.
        const result = updates.then(task, task);
        updates = result.catch(() => undefined);
        return result;
      },

      replace: (settings) =>
        run(async () => {
          const previous = get();
          const restoreStorage = await repository.replace(settings);
          set({ settings: { ...settings }, issues: [], writable: true, status: 'ready' });
          return async () => {
            await restoreStorage();
            set({
              settings: previous.settings,
              issues: previous.issues,
              writable: previous.writable,
              status: previous.status,
            });
          };
        }),

      clear: () =>
        run(async () => {
          try {
            await repository.clear();
          } catch (error) {
            // Part may be gone: show what storage now holds.
            pendingHydration = null;
            await get().hydrate();
            throw error;
          }
          set({ settings: { ...defaults }, issues: [], writable: true, status: 'ready' });
        }),

      recoveryCopies: () => repository.listRecoveryCopies(),
    };
  });
}
