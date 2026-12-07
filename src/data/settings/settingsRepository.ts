import { type RecoveryCopy } from '@/data/persistence/recoveryCopy';
import { type KeyValueStorage } from '@/data/storage/keyValueStorage';
import { type AppSettings } from '@/domain/settings/settings';

import {
  parseSettingsFields,
  SETTINGS_DATA_VERSION,
  settingsEnvelopeSchema,
  settingsSchema,
} from './settings.schema';

export const SETTINGS_STORAGE_KEY = 'subtrack/settings';
/** Raw copy of settings that couldn't be read (wholly or partly) when loaded, saved or imported over. */
export const SETTINGS_BACKUP_KEY = `${SETTINGS_STORAGE_KEY}/backup`;
/**
 * Raw copy of settings from a newer app version that an import replaced. Kept apart from
 * `SETTINGS_BACKUP_KEY`, so a copy made for one reason never overwrites a copy made for the other.
 */
export const SETTINGS_NEWER_BACKUP_KEY = `${SETTINGS_STORAGE_KEY}/backup-newer`;
/** Every key this repository writes, main settings first (what "clear all data" removes). */
export const SETTINGS_STORAGE_KEYS: readonly string[] = [
  SETTINGS_STORAGE_KEY,
  SETTINGS_BACKUP_KEY,
  SETTINGS_NEWER_BACKUP_KEY,
];

/** Some stored settings couldn't be deleted. `remainingKeys` still hold data. */
export class ClearSettingsError extends Error {
  constructor(readonly remainingKeys: readonly string[]) {
    super('Some settings couldn’t be deleted.');
    this.name = 'ClearSettingsError';
  }
}

export type SettingsIssue =
  /** The stored settings were unreadable; they were backed up and defaults are used. */
  | { kind: 'corrupted' }
  /** Some fields were missing or invalid; they were backed up and those fields use defaults. */
  | { kind: 'invalid-fields'; fields: (keyof AppSettings)[] }
  /**
   * Settings written by a newer app version. They are left untouched (never overwritten with
   * defaults); defaults are used in memory and changes can't be saved.
   */
  | { kind: 'newer-version'; version: number };

export type SettingsLoad = {
  settings: AppSettings;
  issues: SettingsIssue[];
  /** False when the stored settings belong to a newer app version: `save` refuses. */
  writable: boolean;
};

/** Saving would overwrite settings written by a newer version of the app. */
export class SettingsReadOnlyError extends Error {
  constructor(readonly storedVersion: number) {
    super('These settings were saved by a newer version of SubTrack and can’t be changed here.');
    this.name = 'SettingsReadOnlyError';
  }
}

/** Undoes a `replace`: restores exactly what was stored before it. */
export type SettingsRestore = () => Promise<void>;

export interface SettingsRepository {
  load(): Promise<SettingsLoad>;
  /** Saves settings; refuses (`SettingsReadOnlyError`) if newer-version settings are stored. */
  save(settings: AppSettings): Promise<AppSettings>;
  /**
   * Explicit replacement (import): overwrites whatever is stored, after backing up stored data
   * that isn't plain current-version settings. Returns a function that restores the previous data.
   */
  replace(settings: AppSettings): Promise<SettingsRestore>;
  /**
   * Removes the stored settings and every recovery copy (clear all data). If the settings can't be
   * removed, the copies are kept; throws `ClearSettingsError` listing what is left.
   */
  clear(): Promise<void>;
  /** Recovery copies of settings on the device. */
  listRecoveryCopies(): Promise<RecoveryCopy[]>;
}

type Inspection =
  | { state: 'empty' }
  | { state: 'current'; raw: string; load: SettingsLoad }
  | { state: 'newer'; raw: string; load: SettingsLoad };

/** Settings stored as one versioned JSON envelope; operations run one at a time. */
export function createSettingsRepository(
  storage: KeyValueStorage,
  defaults: AppSettings,
): SettingsRepository {
  let queue: Promise<unknown> = Promise.resolve();

  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  }

  async function backUp(raw: string, key: string = SETTINGS_BACKUP_KEY): Promise<void> {
    if ((await storage.getItem(key)) !== raw) {
      await storage.setItem(key, raw);
    }
  }

  async function inspect(): Promise<Inspection> {
    const raw = await storage.getItem(SETTINGS_STORAGE_KEY);
    if (raw === null) return { state: 'empty' };
    let envelope: { version: number; settings: unknown };
    try {
      envelope = settingsEnvelopeSchema.parse(JSON.parse(raw));
    } catch {
      const issues: SettingsIssue[] = [{ kind: 'corrupted' }];
      return { state: 'current', raw, load: { settings: { ...defaults }, issues, writable: true } };
    }
    if (envelope.version > SETTINGS_DATA_VERSION) {
      const issues: SettingsIssue[] = [{ kind: 'newer-version', version: envelope.version }];
      return { state: 'newer', raw, load: { settings: { ...defaults }, issues, writable: false } };
    }
    // Version 1 is the only version so far; older versions would migrate here.
    const { settings, invalidFields } = parseSettingsFields(envelope.settings, defaults);
    const issues: SettingsIssue[] =
      invalidFields.length > 0 ? [{ kind: 'invalid-fields', fields: invalidFields }] : [];
    return { state: 'current', raw, load: { settings, issues, writable: true } };
  }

  async function write(settings: AppSettings): Promise<AppSettings> {
    const valid = settingsSchema.parse(settings);
    await storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ version: SETTINGS_DATA_VERSION, settings: valid }),
    );
    return valid;
  }

  return {
    load: () =>
      exclusive(async () => {
        const inspection = await inspect();
        if (inspection.state === 'empty') {
          return { settings: { ...defaults }, issues: [], writable: true };
        }
        // Damaged settings are kept as a raw copy before anything can replace them.
        if (inspection.load.issues.some((i) => i.kind !== 'newer-version')) {
          await backUp(inspection.raw);
        }
        return inspection.load;
      }),

    save: (settings) =>
      exclusive(async () => {
        const inspection = await inspect();
        if (inspection.state === 'newer') {
          const issue = inspection.load.issues[0];
          throw new SettingsReadOnlyError(issue?.kind === 'newer-version' ? issue.version : 0);
        }
        if (inspection.state === 'current' && inspection.load.issues.length > 0) {
          await backUp(inspection.raw);
        }
        return write(settings);
      }),

    replace: (settings) =>
      exclusive(async () => {
        settingsSchema.parse(settings);
        const previous = await storage.getItem(SETTINGS_STORAGE_KEY);
        if (previous !== null) {
          const inspection = await inspect();
          if (inspection.state === 'newer') await backUp(previous, SETTINGS_NEWER_BACKUP_KEY);
          else if (inspection.state === 'current' && inspection.load.issues.length > 0) {
            await backUp(previous);
          }
        }
        await write(settings);
        return () =>
          exclusive(async () => {
            if (previous === null) await storage.removeItem(SETTINGS_STORAGE_KEY);
            else await storage.setItem(SETTINGS_STORAGE_KEY, previous);
          });
      }),

    clear: () =>
      exclusive(async () => {
        try {
          await storage.removeItem(SETTINGS_STORAGE_KEY);
        } catch {
          throw new ClearSettingsError(SETTINGS_STORAGE_KEYS);
        }
        const remaining: string[] = [];
        for (const key of SETTINGS_STORAGE_KEYS.slice(1)) {
          try {
            await storage.removeItem(key);
          } catch {
            remaining.push(key);
          }
        }
        if (remaining.length > 0) throw new ClearSettingsError(remaining);
      }),

    listRecoveryCopies: () =>
      exclusive(async () => {
        const copies: RecoveryCopy[] = [];
        if ((await storage.getItem(SETTINGS_BACKUP_KEY)) !== null) {
          copies.push({ kind: 'damaged-settings' });
        }
        if ((await storage.getItem(SETTINGS_NEWER_BACKUP_KEY)) !== null) {
          copies.push({ kind: 'newer-settings' });
        }
        return copies;
      }),
  };
}
