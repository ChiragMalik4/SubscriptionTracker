import { z } from 'zod';

import { type KeyValueStorage } from '@/data/storage/keyValueStorage';

/**
 * History of the raw subscription data each import replaced. It keeps the
 * `IMPORT_SNAPSHOT_HISTORY` most recent snapshots, in `IMPORT_SNAPSHOT_SLOTS` fixed keys: one more
 * than the history, so a new snapshot always goes into a free key and no existing copy is
 * overwritten. The oldest copy is deleted only after the import has written its data. Each
 * snapshot records its own id, sequence number and time.
 */
export const IMPORT_SNAPSHOT_HISTORY = 3;
export const IMPORT_SNAPSHOT_SLOTS = IMPORT_SNAPSHOT_HISTORY + 1;

const KEY_PREFIX = 'subtrack/subscriptions/backup-before-import';
/**
 * The single pre-import copy written by earlier development builds (raw data, no metadata). It is
 * still disclosed by exports and removed only by "clear all data"; nothing else touches it.
 */
export const LEGACY_IMPORT_BACKUP_KEY = KEY_PREFIX;
export const importSnapshotKey = (slot: number) => `${KEY_PREFIX}-${slot}`;
export const IMPORT_SNAPSHOT_KEYS: readonly string[] = Array.from(
  { length: IMPORT_SNAPSHOT_SLOTS },
  (_, i) => importSnapshotKey(i + 1),
);

const snapshotSchema = z.object({
  kind: z.literal('subtrack-import-snapshot'),
  id: z.string().min(1),
  /** Orders snapshots (newer = higher), independent of the device clock. */
  sequence: z.int().nonnegative(),
  takenAt: z.iso.datetime(),
  /** The replaced data, exactly as it was stored. */
  data: z.string(),
});
export type ImportSnapshot = z.infer<typeof snapshotSchema>;

export type SnapshotSlot = {
  key: string;
  /** Null when the key is free. */
  raw: string | null;
  /** Null for a free key or a stored copy that can't be parsed (treated as the oldest). */
  snapshot: ImportSnapshot | null;
};

function parse(raw: string): ImportSnapshot | null {
  try {
    const result = snapshotSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export async function readSnapshotSlots(storage: KeyValueStorage): Promise<SnapshotSlot[]> {
  return Promise.all(
    IMPORT_SNAPSHOT_KEYS.map(async (key) => {
      const raw = await storage.getItem(key);
      return { key, raw, snapshot: raw === null ? null : parse(raw) };
    }),
  );
}

/** Occupied slots, oldest first (unparsable copies count as the oldest). */
export function occupiedOldestFirst(slots: readonly SnapshotSlot[]): SnapshotSlot[] {
  return slots
    .filter((slot) => slot.raw !== null)
    .sort((a, b) => (a.snapshot?.sequence ?? -1) - (b.snapshot?.sequence ?? -1));
}

/** The current data couldn't be kept as a pre-import snapshot, so the import stopped unchanged. */
export class ImportSnapshotError extends Error {
  constructor(readonly reason: unknown) {
    super(
      'Couldn’t keep a copy of your current data before importing, so nothing was imported. ' +
        'Your data and earlier copies are unchanged.',
    );
    this.name = 'ImportSnapshotError';
  }
}

/** Where a snapshot was saved, and what that key held before (to put back if the import fails). */
export type SavedSnapshot = { key: string; replaced: string | null };

/**
 * Saves `data` as the newest snapshot. Normally it goes into a free key. Only when every slot is
 * taken (an earlier clean-up failed) does it replace the oldest copy — in a single write that
 * either succeeds or leaves the old copy, while the newer copies stay. Nothing is ever deleted
 * first. Throws `ImportSnapshotError` with every existing copy intact if it can't be saved.
 */
export async function saveSnapshot(
  storage: KeyValueStorage,
  data: string,
  { id, takenAt }: { id: string; takenAt: string },
): Promise<SavedSnapshot> {
  try {
    return await writeSnapshot(storage, data, { id, takenAt });
  } catch (error) {
    throw new ImportSnapshotError(error);
  }
}

/** Undoes `saveSnapshot` after a failed import: frees the key, or puts back the copy it replaced. */
export async function discardSnapshot(storage: KeyValueStorage, saved: SavedSnapshot) {
  if (saved.replaced === null) await storage.removeItem(saved.key);
  else await storage.setItem(saved.key, saved.replaced);
}

async function writeSnapshot(
  storage: KeyValueStorage,
  data: string,
  { id, takenAt }: { id: string; takenAt: string },
): Promise<SavedSnapshot> {
  const slots = await readSnapshotSlots(storage);
  const target = slots.find((slot) => slot.raw === null) ?? occupiedOldestFirst(slots)[0];
  if (!target) throw new Error('No snapshot slot available');
  const sequence = Math.max(-1, ...slots.map((slot) => slot.snapshot?.sequence ?? -1)) + 1;
  const snapshot: ImportSnapshot = {
    kind: 'subtrack-import-snapshot',
    id,
    sequence,
    takenAt,
    data,
  };
  await storage.setItem(target.key, JSON.stringify(snapshot));
  return { key: target.key, replaced: target.raw };
}

/** Deletes the oldest snapshots beyond the history size. Best effort: retried on the next import. */
export async function pruneSnapshots(storage: KeyValueStorage): Promise<void> {
  const occupied = occupiedOldestFirst(await readSnapshotSlots(storage));
  for (const slot of occupied.slice(0, Math.max(0, occupied.length - IMPORT_SNAPSHOT_HISTORY))) {
    try {
      await storage.removeItem(slot.key);
    } catch {
      // Kept until a later import prunes it; "clear all data" removes every slot.
    }
  }
}
