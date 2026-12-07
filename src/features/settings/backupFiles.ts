import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { MAX_BACKUP_BYTES } from '@/store/dataManagement';
import { type IsoDate } from '@/domain/date/isoDate';

/**
 * Device file access for backups: the only module that touches the file system, the document
 * picker and the share sheet (kept in one place so screens and hooks can be tested with a fake).
 */
export interface BackupFiles {
  /** Writes the backup to a cache file and opens the share sheet. False if sharing is unavailable. */
  share(text: string, date: IsoDate): Promise<boolean>;
  /** Lets the user pick a backup file; `null` when they cancel. */
  pick(): Promise<PickedBackup | null>;
}

export type PickedBackup =
  | { kind: 'file'; name: string; text: string }
  /** Refused before reading: larger than any real backup. */
  | { kind: 'too-large'; name: string };

export const backupFileName = (date: IsoDate) => `subtrack-backup-${date}.json`;

export const deviceBackupFiles: BackupFiles = {
  async share(text, date) {
    if (!(await Sharing.isAvailableAsync())) return false;
    const file = new File(Paths.cache, backupFileName(date));
    file.create({ overwrite: true });
    await file.write(text);
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      UTI: 'public.json',
      dialogTitle: 'Save or send your SubTrack backup',
    });
    return true;
  },

  async pick() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/json', 'text/plain', 'application/octet-stream'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return null;
    const file = new File(asset.uri);
    const size = asset.size ?? file.size ?? 0;
    if (size > MAX_BACKUP_BYTES) return { kind: 'too-large', name: asset.name };
    return { kind: 'file', name: asset.name, text: await file.text() };
  },
};
