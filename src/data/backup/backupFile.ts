import { z } from 'zod';

import { migrate, UnsupportedDataVersionError } from '@/data/persistence/migrate';
import {
  SETTINGS_DATA_VERSION,
  settingsEnvelopeSchema,
  settingsSchema,
} from '@/data/settings/settings.schema';
import { checkDataset, type Dataset, type DatasetProblems } from '@/data/subscriptions/dataset';
import {
  persistedDataSchema,
  persistedVersionSchema,
} from '@/data/subscriptions/subscription.schema';
import {
  createSubscriptionMigrations,
  SUBSCRIPTIONS_DATA_VERSION,
} from '@/data/subscriptions/subscriptionMigrations';
import { type IsoDate } from '@/domain/date/isoDate';
import { type AppSettings } from '@/domain/settings/settings';

/** Identifies a SubTrack backup file. */
export const BACKUP_FORMAT = 'subtrack-backup';
/** Version of the file wrapper; the settings and data inside carry their own versions. */
export const BACKUP_FORMAT_VERSION = 1;
/** Larger files are refused before parsing (a real backup is far smaller). */
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

/** Everything a backup holds: settings plus the subscriptions and payments. */
export type BackupContents = Dataset & { settings: AppSettings };

export type ParsedBackup = BackupContents & {
  /** When the backup was made (ISO timestamp), if recorded. */
  exportedAt: string | null;
};

export type BackupError =
  | { kind: 'too-large' }
  | { kind: 'not-json' }
  | { kind: 'not-a-backup' }
  /** Made by a newer version of SubTrack (file format, settings or data). */
  | { kind: 'newer-version' }
  | { kind: 'invalid-settings' }
  | { kind: 'invalid-data'; problems: DatasetProblems | null };

export type BackupParse = { ok: true; backup: ParsedBackup } | { ok: false; error: BackupError };

const fileSchema = z.looseObject({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.int().positive(),
  exportedAt: z.iso.datetime().nullable().optional(),
  settings: z.unknown(),
  data: z.unknown(),
});

/** The backup file text (pretty-printed JSON). */
export function serializeBackup(contents: BackupContents, exportedAt: Date): string {
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      exportedAt: exportedAt.toISOString(),
      settings: { version: SETTINGS_DATA_VERSION, settings: contents.settings },
      data: {
        version: SUBSCRIPTIONS_DATA_VERSION,
        subscriptions: contents.subscriptions,
        payments: contents.payments,
        removedSubscriptionIds: contents.removedSubscriptionIds,
      },
    },
    null,
    2,
  );
}

/**
 * Reads and fully validates a backup. Every record must be valid and consistent: one problem
 * rejects the whole file, so an import is all or nothing. Older data versions are upgraded with
 * the app's migrations (`today` is their reference date).
 */
export function parseBackup(text: string, { today }: { today: IsoDate }): BackupParse {
  const fail = (error: BackupError): BackupParse => ({ ok: false, error });
  if (text.length > MAX_BACKUP_BYTES) return fail({ kind: 'too-large' });

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail({ kind: 'not-json' });
  }

  const file = fileSchema.safeParse(json);
  if (!file.success) return fail({ kind: 'not-a-backup' });
  if (file.data.formatVersion > BACKUP_FORMAT_VERSION) return fail({ kind: 'newer-version' });

  const settingsEnvelope = settingsEnvelopeSchema.safeParse(file.data.settings);
  if (!settingsEnvelope.success) return fail({ kind: 'invalid-settings' });
  if (settingsEnvelope.data.version > SETTINGS_DATA_VERSION) return fail({ kind: 'newer-version' });
  const settings = settingsSchema.safeParse(settingsEnvelope.data.settings);
  if (!settings.success) return fail({ kind: 'invalid-settings' });

  let envelope: {
    subscriptions: unknown[];
    payments: unknown[];
    removedSubscriptionIds: unknown[];
  };
  try {
    const { version } = persistedVersionSchema.parse(file.data.data);
    const migrations = createSubscriptionMigrations({ today });
    envelope = persistedDataSchema.parse(
      migrate(file.data.data, version, SUBSCRIPTIONS_DATA_VERSION, migrations),
    );
  } catch (error) {
    if (error instanceof UnsupportedDataVersionError) return fail({ kind: 'newer-version' });
    return fail({ kind: 'invalid-data', problems: null });
  }

  const check = checkDataset(
    envelope.subscriptions,
    envelope.payments,
    envelope.removedSubscriptionIds,
  );
  if (!check.ok) return fail({ kind: 'invalid-data', problems: check.problems });

  return {
    ok: true,
    backup: { ...check.dataset, settings: settings.data, exportedAt: file.data.exportedAt ?? null },
  };
}
