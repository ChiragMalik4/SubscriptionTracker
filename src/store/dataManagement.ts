import {
  type BackupError,
  parseBackup,
  type ParsedBackup,
  serializeBackup,
} from '@/data/backup/backupFile';
import { describeDatasetProblems } from '@/data/subscriptions/dataset';
import { type ExportExclusions, hasExclusions } from '@/data/subscriptions/subscriptionRepository';
import { toIsoDate } from '@/domain/date/isoDate';

import { type ExchangeRateStore } from './exchangeRateStore';
import { type RecoveryCopy, type SettingsState, type SettingsStore } from './settingsStore';
import { type SubscriptionStore } from './subscriptionStore';

export { MAX_BACKUP_BYTES, type ParsedBackup } from '@/data/backup/backupFile';

/**
 * Backup export/import and "clear all data" across the settings and subscriptions stores. Device
 * files stay in the feature layer; notifications are passed in (this layer never imports them).
 */
export type DataManagementDeps = {
  subscriptions: SubscriptionStore;
  settings: SettingsStore;
  /** Cached exchange rates: never in backups, deleted by Clear All. */
  exchangeRates: ExchangeRateStore;
  /** Removes SubTrack's scheduled and delivered reminders. */
  clearNotifications: () => Promise<void>;
  now: () => Date;
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Saved settings a backup can't carry as they are: `all` (unreadable, from a newer version, or not
 * loaded — defaults would be exported) or `some` (damaged fields — defaults exported for them).
 */
export type SettingsGap = 'all' | 'some' | null;

export function settingsGap(state: Pick<SettingsState, 'status' | 'issues'>): SettingsGap {
  if (state.status !== 'ready') return 'all';
  if (state.issues.some((i) => i.kind === 'newer-version' || i.kind === 'corrupted')) return 'all';
  if (state.issues.some((i) => i.kind === 'invalid-fields')) return 'some';
  return null;
}

const RECOVERY_COPY_LABELS: {
  [K in RecoveryCopy['kind']]: (copy: Extract<RecoveryCopy, { kind: K }>) => string;
} = {
  'damaged-data': () => 'A copy of subscription data that couldn’t be read',
  'pre-upgrade': () => 'A copy of your data from before an app update',
  'pre-import': ({ takenAt }) =>
    takenAt.length === 1
      ? 'A copy of your data from before your last import'
      : `${takenAt.length} copies of your data from before your last ${takenAt.length} imports`,
  'damaged-settings': () => 'A copy of settings that couldn’t be read',
  'newer-settings': () => 'A copy of settings saved by a newer version of SubTrack',
};

/** "A copy of …" for one recovery copy (or group of pre-import snapshots). */
export function describeRecoveryCopy(copy: RecoveryCopy): string {
  return (RECOVERY_COPY_LABELS[copy.kind] as (c: RecoveryCopy) => string)(copy);
}

/**
 * Why a backup made now would be incomplete, one entry per gap; empty when it is complete.
 * `recoveryCopies` lists every SubTrack recovery copy on the device (data and settings).
 */
export function exportWarnings(
  exclusions: ExportExclusions,
  settings: SettingsGap,
  recoveryCopies: readonly RecoveryCopy[] = exclusions.recoveryCopies,
): string[] {
  const warnings: string[] = [];
  if (exclusions.unreadable) {
    warnings.push('Your saved subscription data couldn’t be read, so it isn’t included.');
  }
  if (exclusions.invalidRecords > 0) {
    warnings.push(
      `${plural(exclusions.invalidRecords, 'damaged record', 'damaged records')} can’t be included.`,
    );
  }
  if (exclusions.hiddenPayments > 0) {
    warnings.push(
      `${plural(exclusions.hiddenPayments, 'payment', 'payments')} without a subscription ` +
        `${exclusions.hiddenPayments === 1 ? 'isn’t' : 'aren’t'} shown in the app and won’t be included.`,
    );
  }
  if (recoveryCopies.length > 0) {
    warnings.push(
      'These recovery copies are kept on this device and won’t be in the exported file:\n' +
        recoveryCopies.map((copy) => `• ${describeRecoveryCopy(copy)}`).join('\n'),
    );
  }
  if (settings === 'all') {
    warnings.push(
      'Your saved settings couldn’t be read, so default settings are included instead.',
    );
  } else if (settings === 'some') {
    warnings.push('Some saved settings couldn’t be read, so their defaults are included instead.');
  }
  return warnings;
}

export type PreparedExport = {
  text: string;
  subscriptionCount: number;
  paymentCount: number;
  /** Non-empty when the backup leaves stored data out: the user must be told before sharing. */
  warnings: string[];
};

/** Builds the backup text from the stored data and lists anything it leaves out. */
export async function prepareExport(deps: DataManagementDeps): Promise<PreparedExport> {
  const snapshot = await deps.subscriptions.getState().exportSnapshot();
  const settingsState = deps.settings.getState();
  const gap = settingsGap(settingsState);
  const recoveryCopies = [
    ...snapshot.exclusions.recoveryCopies,
    ...(await settingsState.recoveryCopies()),
  ];
  const warnings =
    hasExclusions(snapshot.exclusions) || gap !== null || recoveryCopies.length > 0
      ? exportWarnings(snapshot.exclusions, gap, recoveryCopies)
      : [];
  const text = serializeBackup(
    {
      settings: settingsState.settings,
      subscriptions: snapshot.subscriptions,
      payments: snapshot.payments,
      removedSubscriptionIds: snapshot.removedSubscriptionIds,
    },
    deps.now(),
  );
  return {
    text,
    subscriptionCount: snapshot.subscriptions.length,
    paymentCount: snapshot.payments.length,
    warnings,
  };
}

export type BackupRead =
  { kind: 'rejected'; message: string } | { kind: 'ready'; backup: ParsedBackup };

const BACKUP_ERROR_MESSAGES: Record<Exclude<BackupError['kind'], 'invalid-data'>, string> = {
  'too-large': 'This file is too large to be a SubTrack backup.',
  'not-json': 'This file isn’t a SubTrack backup (it isn’t valid JSON).',
  'not-a-backup': 'This file isn’t a SubTrack backup.',
  'newer-version':
    'This backup was made by a newer version of SubTrack. Update the app to import it.',
  'invalid-settings': 'The settings in this backup are damaged.',
};

export function backupErrorMessage(error: BackupError): string {
  if (error.kind !== 'invalid-data') return BACKUP_ERROR_MESSAGES[error.kind];
  return error.problems
    ? `This backup contains ${describeDatasetProblems(error.problems)}.`
    : 'The data in this backup is damaged.';
}

export const BACKUP_TOO_LARGE_MESSAGE = BACKUP_ERROR_MESSAGES['too-large'];

/** Validates a whole backup file's text. Nothing is changed. */
export function readBackup(text: string, now: Date): BackupRead {
  const result = parseBackup(text, { today: toIsoDate(now) });
  if (!result.ok) return { kind: 'rejected', message: backupErrorMessage(result.error) };
  return { kind: 'ready', backup: result.backup };
}

/** Thrown when an import failed; `restored` says whether everything is as it was before. */
export class ImportFailedError extends Error {
  constructor(
    readonly reason: unknown,
    readonly restored: boolean,
  ) {
    super(
      restored
        ? 'Nothing was changed: your existing data and settings are kept.'
        : 'Your subscriptions are unchanged, but your settings couldn’t be restored. Check them in Settings.',
    );
    this.name = 'ImportFailedError';
  }
}

/**
 * Replaces settings, subscriptions and payments with the backup's. Settings are replaced first
 * (they can be undone exactly); if the data then fails, the settings are put back, so either
 * everything is imported or nothing is.
 */
export async function importBackup(deps: DataManagementDeps, backup: ParsedBackup): Promise<void> {
  let undoSettings: () => Promise<void>;
  try {
    undoSettings = await deps.settings.getState().replace(backup.settings);
  } catch (error) {
    throw new ImportFailedError(error, true);
  }
  try {
    await deps.subscriptions.getState().replaceAll({
      subscriptions: backup.subscriptions,
      payments: backup.payments,
      removedSubscriptionIds: backup.removedSubscriptionIds,
    });
  } catch (error) {
    try {
      await undoSettings();
    } catch {
      throw new ImportFailedError(error, false);
    }
    throw new ImportFailedError(error, true);
  }
}

export type ClearStep = 'subscriptions' | 'settings' | 'exchangeRates' | 'notifications';

export const CLEAR_STEP_LABELS: Record<ClearStep, string> = {
  subscriptions: 'subscriptions, payment history and recovery copies',
  settings: 'settings',
  exchangeRates: 'saved exchange rates',
  notifications: 'scheduled payment reminders',
};

/** Clear all ran, but these steps failed (the others completed). */
export class ClearAllError extends Error {
  constructor(readonly failed: readonly ClearStep[]) {
    super(`Couldn’t delete: ${failed.map((step) => CLEAR_STEP_LABELS[step]).join('; ')}.`);
    this.name = 'ClearAllError';
  }
}

/**
 * Deletes all SubTrack data on the device: subscriptions and payments with every recovery copy,
 * settings, cached exchange rates, and SubTrack's notifications (other notifications are never touched; skipped, and
 * reported, while subscriptions remain). Every other step is attempted; resolves only if all succeeded, otherwise rejects with the steps that failed. The
 * stores reload from storage after a failure, so the app shows what is actually left.
 */
export async function clearAllData(deps: DataManagementDeps): Promise<void> {
  const failed: ClearStep[] = [];
  const attempt = async (step: ClearStep, action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      console.warn(`Clear all data: ${step} failed`, error);
      failed.push(step);
    }
  };
  await attempt('subscriptions', () => deps.subscriptions.getState().clearAll());
  await attempt('settings', () => deps.settings.getState().clear());
  await attempt('exchangeRates', () => deps.exchangeRates.getState().clear());
  if (failed.includes('subscriptions')) {
    // Subscriptions are still stored: their reminders stay too (and are reported as not deleted).
    failed.push('notifications');
  } else {
    await attempt('notifications', deps.clearNotifications);
  }
  if (failed.length > 0) throw new ClearAllError(failed);
}
