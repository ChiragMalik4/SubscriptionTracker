import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { toIsoDate } from '@/domain/date/isoDate';
import { displayDate } from '@/lib/format';
import { clearReminderNotifications } from '@/notifications/appReminders';
import {
  BACKUP_TOO_LARGE_MESSAGE,
  ClearAllError,
  clearAllData,
  type DataManagementDeps,
  importBackup,
  ImportFailedError,
  type ParsedBackup,
  prepareExport,
  type PreparedExport,
  readBackup,
} from '@/store/dataManagement';
import { exchangeRateStore } from '@/store/useExchangeRateStore';
import { settingsStore } from '@/store/useSettingsStore';
import { subscriptionStore } from '@/store/useSubscriptionStore';

import { type BackupFiles, deviceBackupFiles } from '../backupFiles';

export type DataAction = 'export' | 'import' | 'clear';

const appDeps: DataManagementDeps = {
  subscriptions: subscriptionStore,
  settings: settingsStore,
  exchangeRates: exchangeRateStore,
  clearNotifications: clearReminderNotifications,
  now: () => new Date(),
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Please try again.';

/** Resolves true when the user picks `confirm`, false on Cancel or dismiss. */
function confirm(
  title: string,
  message: string,
  confirmLabel: string,
  destructive = false,
): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        {
          text: confirmLabel,
          style: destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}

function backupSummary(backup: ParsedBackup): string {
  const made = backup.exportedAt
    ? ` made on ${displayDate(toIsoDate(new Date(backup.exportedAt)))}`
    : '';
  return (
    `This backup${made} has ${plural(backup.subscriptions.length, 'subscription', 'subscriptions')} ` +
    `and ${plural(backup.payments.length, 'payment', 'payments')}.`
  );
}

/**
 * Export, import and clear-all for the Settings screen: confirmations, warnings and results are
 * shown as alerts. `busy` names the running action (one at a time). The actions start the flow and
 * return immediately (it waits on the user's answers to alerts).
 */
export function useDataManagement(
  files: BackupFiles = deviceBackupFiles,
  deps: DataManagementDeps = appDeps,
) {
  const [busy, setBusy] = useState<DataAction | null>(null);
  // A ref, not `busy`: a second tap before the re-render must not start another flow.
  const running = useRef(false);

  const run = useCallback(async (action: DataAction, task: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(action);
    try {
      await task();
    } finally {
      running.current = false;
      setBusy(null);
    }
  }, []);

  const exportData = useCallback(
    () =>
      void run('export', async () => {
        let prepared: PreparedExport;
        try {
          prepared = await prepareExport(deps);
        } catch (error) {
          Alert.alert('Couldn’t create a backup', messageOf(error));
          return;
        }
        if (prepared.warnings.length > 0) {
          const proceed = await confirm(
            'This backup won’t include everything',
            `${prepared.warnings.join('\n\n')}\n\nExport the rest anyway?`,
            'Export anyway',
          );
          if (!proceed) return;
        }
        try {
          const shared = await files.share(prepared.text, toIsoDate(deps.now()));
          if (!shared) Alert.alert('Can’t export', 'Sharing files isn’t available on this device.');
        } catch (error) {
          Alert.alert('Couldn’t export the backup', messageOf(error));
        }
      }),
    [run, files, deps],
  );

  const importData = useCallback(
    () =>
      void run('import', async () => {
        let text: string;
        try {
          const picked = await files.pick();
          if (!picked) return;
          if (picked.kind === 'too-large') {
            Alert.alert('Can’t import this file', BACKUP_TOO_LARGE_MESSAGE);
            return;
          }
          text = picked.text;
        } catch (error) {
          Alert.alert('Couldn’t open the file', messageOf(error));
          return;
        }
        const read = readBackup(text, deps.now());
        if (read.kind === 'rejected') {
          Alert.alert('Can’t import this file', `${read.message}\n\nNothing was changed.`);
          return;
        }
        const proceed = await confirm(
          'Replace all data?',
          `${backupSummary(read.backup)}\n\nImporting replaces all subscriptions, payment ` +
            'history and settings on this device. This can’t be undone.',
          'Replace',
          true,
        );
        if (!proceed) return;
        try {
          await importBackup(deps, read.backup);
        } catch (error) {
          const detail = error instanceof ImportFailedError ? error.message : messageOf(error);
          const reason =
            error instanceof ImportFailedError ? messageOf(error.reason) : 'Please try again.';
          Alert.alert('Import failed', `${reason}\n\n${detail}`);
          return;
        }
        Alert.alert(
          'Import complete',
          `Imported ${plural(read.backup.subscriptions.length, 'subscription', 'subscriptions')} ` +
            `and ${plural(read.backup.payments.length, 'payment', 'payments')}.`,
        );
      }),
    [run, files, deps],
  );

  const clearData = useCallback(
    () =>
      void run('clear', async () => {
        const proceed = await confirm(
          'Delete all data?',
          'This permanently deletes all subscriptions, payment history and settings on this ' +
            'device, including recovery copies, and removes SubTrack’s reminders. Export a ' +
            'backup first if you might need them.',
          'Delete everything',
          true,
        );
        if (!proceed) return;
        try {
          await clearAllData(deps);
        } catch (error) {
          Alert.alert(
            'Not everything was deleted',
            `${error instanceof ClearAllError ? error.message : messageOf(error)} Please try again.`,
          );
          return;
        }
        Alert.alert('All data deleted', 'SubTrack is back to a fresh start.');
      }),
    [run, deps],
  );

  return { busy, exportData, importData, clearData };
}
