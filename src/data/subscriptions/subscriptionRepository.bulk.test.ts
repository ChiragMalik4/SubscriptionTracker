import { createMemoryKeyValueStorage } from '@/data/storage/memoryKeyValueStorage';
import { type KeyValueStorage } from '@/data/storage/keyValueStorage';
import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import {
  IMPORT_SNAPSHOT_HISTORY,
  IMPORT_SNAPSHOT_KEYS,
  importSnapshotKey,
  ImportSnapshotError,
  LEGACY_IMPORT_BACKUP_KEY,
  readSnapshotSlots,
} from './importSnapshots';
import {
  ClearDataError,
  createSubscriptionRepository,
  ImportValidationError,
  migrationBackupKey,
  SUBSCRIPTION_STORAGE_KEYS,
  SUBSCRIPTIONS_BACKUP_KEY,
  SUBSCRIPTIONS_STORAGE_KEY,
} from './subscriptionRepository';

const NOW = new Date('2026-04-01T10:00:00.000Z');
const netflix = buildSubscription({ id: 'n', name: 'Netflix' });
const spotify = buildSubscription({ id: 's', name: 'Spotify', anchorDate: '2026-01-20' });
const paid = buildPaidPayment({ id: 'p1', subscriptionId: 'n', dueDate: '2026-01-07' });
const failed = buildFailedPayment({ id: 'p2', subscriptionId: 's', dueDate: '2026-01-20' });

const envelope = (subscriptions: unknown[], payments: unknown[] = []) =>
  JSON.stringify({ version: 4, subscriptions, payments, removedSubscriptionIds: [] });

function setup(
  initial: Record<string, string> = {},
  wrap?: (s: KeyValueStorage) => KeyValueStorage,
) {
  const memory = createMemoryKeyValueStorage(initial);
  let counter = 0;
  const repository = createSubscriptionRepository(wrap ? wrap(memory) : memory, {
    now: () => NOW,
    generateId: () => `id-${++counter}`,
  });
  return { memory, repository };
}

/** Stored pre-import snapshots, newest first: the data each replaced. */
async function snapshots(storage: KeyValueStorage) {
  const slots = await readSnapshotSlots(storage);
  return slots
    .flatMap((slot) => (slot.snapshot ? [slot.snapshot] : []))
    .sort((a, b) => b.sequence - a.sequence);
}

describe('subscription repository — export snapshot', () => {
  it('returns the visible data and nothing excluded for healthy storage', async () => {
    const { repository } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: envelope([netflix], [paid]) });
    expect(await repository.exportSnapshot()).toEqual({
      subscriptions: [netflix],
      payments: [paid],
      removedSubscriptionIds: [],
      exclusions: { hiddenPayments: 0, invalidRecords: 0, unreadable: false, recoveryCopies: [] },
    });
  });

  it('counts hidden payments without a loaded subscription', async () => {
    const orphan = buildPaidPayment({ id: 'o', subscriptionId: 'deleted' });
    const { repository } = setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([netflix], [paid, orphan]),
    });
    const snapshot = await repository.exportSnapshot();
    expect(snapshot.payments).toEqual([paid]);
    expect(snapshot.exclusions.hiddenPayments).toBe(1);
  });

  it('reports invalid records and unreadable data, and the copies they left', async () => {
    const withInvalid = setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([netflix, { id: 'bad' }], [paid]),
    });
    expect((await withInvalid.repository.exportSnapshot()).exclusions).toEqual({
      hiddenPayments: 0,
      invalidRecords: 1,
      unreadable: false,
      recoveryCopies: [{ kind: 'damaged-data' }], // the load just backed the damaged data up
    });

    const unreadable = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: '{oops' });
    expect((await unreadable.repository.exportSnapshot()).exclusions).toMatchObject({
      unreadable: true,
      recoveryCopies: [{ kind: 'damaged-data' }],
    });
  });

  it('lists every recovery copy: damaged data, pre-upgrade data and pre-import snapshots', async () => {
    const { repository } = setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([netflix]),
      [SUBSCRIPTIONS_BACKUP_KEY]: 'damaged',
      [migrationBackupKey(1)]: 'v1',
    });
    await repository.replaceAll({
      subscriptions: [spotify],
      payments: [],
      removedSubscriptionIds: [],
    });
    await repository.replaceAll({
      subscriptions: [netflix],
      payments: [],
      removedSubscriptionIds: [],
    });
    expect((await repository.exportSnapshot()).exclusions.recoveryCopies).toEqual([
      { kind: 'damaged-data' },
      { kind: 'pre-upgrade', fromVersion: 1 },
      { kind: 'pre-import', takenAt: [NOW.toISOString(), NOW.toISOString()] },
    ]);
  });
});

describe('subscription repository — replace all (import)', () => {
  it('validates, snapshots the replaced data and writes the new data', async () => {
    const before = envelope([netflix], [paid]);
    const { repository, memory } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: before });
    await repository.replaceAll({
      subscriptions: [spotify],
      payments: [failed],
      removedSubscriptionIds: [],
    });

    expect(await snapshots(memory)).toEqual([
      {
        kind: 'subtrack-import-snapshot',
        id: 'id-1',
        sequence: 0,
        takenAt: NOW.toISOString(),
        data: before,
      },
    ]);
    expect(await repository.load()).toEqual({
      subscriptions: [spotify],
      payments: [failed],
      issues: [],
    });
  });

  it('takes no snapshot when nothing was stored', async () => {
    const { repository, memory } = setup();
    await repository.replaceAll({
      subscriptions: [spotify],
      payments: [],
      removedSubscriptionIds: [],
    });
    expect(await snapshots(memory)).toEqual([]);
  });

  it('keeps the three most recent pre-import snapshots across repeated imports', async () => {
    const { repository, memory } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: envelope([]) });
    const versions = ['a', 'b', 'c', 'd', 'e'].map((name) =>
      envelope([buildSubscription({ id: name, name })]),
    );
    for (const version of versions) {
      await repository.replaceAll(JSON.parse(version) as never);
    }
    const kept = await snapshots(memory);
    expect(kept).toHaveLength(IMPORT_SNAPSHOT_HISTORY);
    // Newest first: each snapshot is the data the next import replaced.
    expect(kept.map((s) => s.data)).toEqual([versions[3], versions[2], versions[1]]);
    expect(new Set(kept.map((s) => s.id)).size).toBe(IMPORT_SNAPSHOT_HISTORY);
    expect(kept.map((s) => s.sequence)).toEqual([4, 3, 2]);
  });

  it('rejects the whole dataset if any record is invalid, changing nothing', async () => {
    const before = envelope([netflix], [paid]);
    const { repository, memory } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: before });
    const cases = [
      { subscriptions: [spotify, { ...netflix, amount: -1 }], payments: [] },
      { subscriptions: [spotify], payments: [paid] }, // payment of a missing subscription
      { subscriptions: [spotify, { ...netflix, id: 's' }], payments: [] }, // duplicate id
      {
        subscriptions: [netflix],
        payments: [paid, { ...paid, id: 'p9' }], // second success for one occurrence
      },
    ];
    for (const dataset of cases) {
      await expect(
        repository.replaceAll({ ...dataset, removedSubscriptionIds: [] } as never),
      ).rejects.toBeInstanceOf(ImportValidationError);
    }
    expect(memory.snapshot()).toEqual({ [SUBSCRIPTIONS_STORAGE_KEY]: before });
  });

  it('accepts valid history that recording rules would refuse today', async () => {
    const { repository } = setup();
    // Off the current schedule (the anchor date was edited) and "future" (device clock moved).
    const history = [
      { ...paid, id: 'a', dueDate: '2026-01-08', paidOn: '2026-01-08' },
      { ...paid, id: 'b', dueDate: '2026-05-07', paidOn: '2026-05-07' },
    ];
    await repository.replaceAll({
      subscriptions: [netflix],
      payments: history,
      removedSubscriptionIds: [],
    });
    expect((await repository.load()).payments).toEqual(history);
  });

  it('writes nothing when the snapshot can’t be saved, keeping data and earlier copies', async () => {
    const before = envelope([netflix], [paid]);
    let failSnapshots = false;
    const { repository, memory } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: before }, (storage) => ({
      ...storage,
      setItem: (key, value) =>
        failSnapshots && IMPORT_SNAPSHOT_KEYS.includes(key)
          ? Promise.reject(new Error('disk full'))
          : storage.setItem(key, value),
    }));
    await repository.replaceAll({
      subscriptions: [spotify],
      payments: [],
      removedSubscriptionIds: [],
    }); // one earlier copy
    const earlier = memory.snapshot();

    failSnapshots = true;
    await expect(
      repository.replaceAll({ subscriptions: [netflix], payments: [], removedSubscriptionIds: [] }),
    ).rejects.toBeInstanceOf(ImportSnapshotError);
    expect(memory.snapshot()).toEqual(earlier);
  });

  it('keeps the existing data and every earlier copy when the data write fails', async () => {
    let failData = false;
    const { repository, memory } = setup(
      { [SUBSCRIPTIONS_STORAGE_KEY]: envelope([]) },
      (storage) => ({
        ...storage,
        setItem: (key, value) =>
          failData && key === SUBSCRIPTIONS_STORAGE_KEY
            ? Promise.reject(new Error('disk full'))
            : storage.setItem(key, value),
      }),
    );
    // Fill the history: three earlier snapshots.
    for (const name of ['a', 'b', 'c']) {
      await repository.replaceAll({
        subscriptions: [buildSubscription({ id: name })],
        payments: [],
        removedSubscriptionIds: [],
      });
    }
    const before = memory.snapshot();

    failData = true;
    await expect(
      repository.replaceAll({ subscriptions: [spotify], payments: [], removedSubscriptionIds: [] }),
    ).rejects.toThrow('disk full');
    // The failed import's snapshot was removed again; nothing else changed (the oldest copy too).
    expect(memory.snapshot()).toEqual(before);
  });

  describe('when an earlier clean-up left all four slots taken', () => {
    const old = (sequence: number) =>
      JSON.stringify({
        kind: 'subtrack-import-snapshot',
        id: `old-${sequence}`,
        sequence,
        takenAt: NOW.toISOString(),
        data: `data-${sequence}`,
      });
    const full = {
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([netflix]),
      ...Object.fromEntries(IMPORT_SNAPSHOT_KEYS.map((key, i) => [key, old(i + 1)])),
    };

    it('replaces the oldest copy in one write and imports, keeping the three newest', async () => {
      const { repository, memory } = setup(full);
      await repository.replaceAll({
        subscriptions: [spotify],
        payments: [],
        removedSubscriptionIds: [],
      });
      const kept = await snapshots(memory);
      expect(kept.map((s) => s.id)).toEqual(['id-1', 'old-4', 'old-3']);
      expect(kept[0]?.data).toBe(full[SUBSCRIPTIONS_STORAGE_KEY]);
      expect((await repository.load()).subscriptions).toEqual([spotify]);
    });

    it('never deletes a copy before the new one is written', async () => {
      const removed: string[] = [];
      const { repository } = setup(full, (storage) => ({
        ...storage,
        setItem: (key, value) => {
          // At the moment the new snapshot is written, every old copy must still exist.
          if (IMPORT_SNAPSHOT_KEYS.includes(key)) expect(removed).toEqual([]);
          return storage.setItem(key, value);
        },
        removeItem: (key) => {
          removed.push(key);
          return storage.removeItem(key);
        },
      }));
      await repository.replaceAll({
        subscriptions: [spotify],
        payments: [],
        removedSubscriptionIds: [],
      });
    });

    it('stops with a clear error, changing nothing, when the copy can’t be written', async () => {
      const { repository, memory } = setup(full, (storage) => ({
        ...storage,
        setItem: (key, value) =>
          IMPORT_SNAPSHOT_KEYS.includes(key)
            ? Promise.reject(new Error('disk full'))
            : storage.setItem(key, value),
      }));
      const error = await repository
        .replaceAll({ subscriptions: [spotify], payments: [], removedSubscriptionIds: [] })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ImportSnapshotError);
      expect((error as Error).message).toMatch(/nothing was imported/);
      expect(memory.snapshot()).toEqual(full);
    });

    it('stops with a clear error, changing nothing, when the slots can’t be read', async () => {
      const { repository, memory } = setup(full, (storage) => ({
        ...storage,
        getItem: (key) =>
          IMPORT_SNAPSHOT_KEYS.includes(key)
            ? Promise.reject(new Error('io'))
            : storage.getItem(key),
      }));
      await expect(
        repository.replaceAll({
          subscriptions: [spotify],
          payments: [],
          removedSubscriptionIds: [],
        }),
      ).rejects.toBeInstanceOf(ImportSnapshotError);
      expect(memory.snapshot()).toEqual(full);
    });

    it('puts the replaced oldest copy back when the data write fails', async () => {
      const { repository, memory } = setup(full, (storage) => ({
        ...storage,
        setItem: (key, value) =>
          key === SUBSCRIPTIONS_STORAGE_KEY
            ? Promise.reject(new Error('disk full'))
            : storage.setItem(key, value),
      }));
      await expect(
        repository.replaceAll({
          subscriptions: [spotify],
          payments: [],
          removedSubscriptionIds: [],
        }),
      ).rejects.toThrow('disk full');
      expect(memory.snapshot()).toEqual(full);
    });
  });

  describe('legacy single pre-import copy', () => {
    const legacy = { [LEGACY_IMPORT_BACKUP_KEY]: 'data before an early-build import' };

    it('is disclosed with the snapshots (oldest, no recorded time)', async () => {
      const { repository } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: envelope([netflix]), ...legacy });
      expect((await repository.exportSnapshot()).exclusions.recoveryCopies).toEqual([
        { kind: 'pre-import', takenAt: [null] },
      ]);
      await repository.replaceAll({
        subscriptions: [spotify],
        payments: [],
        removedSubscriptionIds: [],
      });
      expect((await repository.exportSnapshot()).exclusions.recoveryCopies).toEqual([
        { kind: 'pre-import', takenAt: [NOW.toISOString(), null] },
      ]);
    });

    it('is never touched by imports, pruning or failed imports', async () => {
      const { repository, memory } = setup(
        { [SUBSCRIPTIONS_STORAGE_KEY]: envelope([]), ...legacy },
        (storage) => ({
          ...storage,
          setItem: (key, value) =>
            value.includes('"fail"')
              ? Promise.reject(new Error('io'))
              : storage.setItem(key, value),
        }),
      );
      for (const name of ['a', 'b', 'c', 'd', 'e']) {
        await repository.replaceAll({
          subscriptions: [buildSubscription({ id: name })],
          payments: [],
          removedSubscriptionIds: [],
        });
      }
      await expect(
        repository.replaceAll({
          subscriptions: [buildSubscription({ id: 'fail' })],
          payments: [],
          removedSubscriptionIds: [],
        }),
      ).rejects.toThrow();
      expect(memory.snapshot()[LEGACY_IMPORT_BACKUP_KEY]).toBe(legacy[LEGACY_IMPORT_BACKUP_KEY]);
      expect(await snapshots(memory)).toHaveLength(IMPORT_SNAPSHOT_HISTORY);
    });
  });

  it('replaces data from a newer app version only after keeping a raw copy', async () => {
    const newer = JSON.stringify({ version: 99, subscriptions: [], payments: [] });
    const { repository, memory } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: newer });
    await repository.replaceAll({
      subscriptions: [netflix],
      payments: [],
      removedSubscriptionIds: [],
    });
    expect((await snapshots(memory)).map((s) => s.data)).toEqual([newer]);
  });
});

describe('subscription repository — clear all', () => {
  const everything = {
    [SUBSCRIPTIONS_STORAGE_KEY]: envelope([netflix], [paid]),
    [SUBSCRIPTIONS_BACKUP_KEY]: 'damaged',
    [migrationBackupKey(1)]: 'v1',
    ...Object.fromEntries(IMPORT_SNAPSHOT_KEYS.map((key) => [key, 'snapshot'])),
    [LEGACY_IMPORT_BACKUP_KEY]: 'legacy pre-import copy',
    'subtrack/settings': 'not this repository’s',
  };

  it('removes the data and every recovery copy, including all snapshots, and nothing else', async () => {
    const { repository, memory } = setup(everything);
    await repository.clearAll();
    expect(memory.snapshot()).toEqual({ 'subtrack/settings': 'not this repository’s' });
    expect(await repository.load()).toEqual({ subscriptions: [], payments: [], issues: [] });
  });

  it('reports exactly which keys are left when some removals fail', async () => {
    const stuck = importSnapshotKey(2);
    const { repository, memory } = setup(everything, (storage) => ({
      ...storage,
      removeItem: (key) =>
        key === stuck ? Promise.reject(new Error('io')) : storage.removeItem(key),
    }));
    const error = await repository.clearAll().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ClearDataError);
    expect((error as ClearDataError).remainingKeys).toEqual([stuck]);
    expect(memory.snapshot()[SUBSCRIPTIONS_STORAGE_KEY]).toBeUndefined();
  });

  it('keeps the recovery copies when the main data can’t be removed', async () => {
    const { repository, memory } = setup(everything, (storage) => ({
      ...storage,
      removeItem: (key) =>
        key === SUBSCRIPTIONS_STORAGE_KEY
          ? Promise.reject(new Error('io'))
          : storage.removeItem(key),
    }));
    await expect(repository.clearAll()).rejects.toBeInstanceOf(ClearDataError);
    expect(memory.snapshot()).toEqual(everything);
  });

  it('lists every key it writes', () => {
    expect(SUBSCRIPTION_STORAGE_KEYS).toEqual([
      SUBSCRIPTIONS_STORAGE_KEY,
      SUBSCRIPTIONS_BACKUP_KEY,
      migrationBackupKey(1),
      migrationBackupKey(2),
      migrationBackupKey(3),
      'subtrack/subscriptions/backup-before-import-1',
      'subtrack/subscriptions/backup-before-import-2',
      'subtrack/subscriptions/backup-before-import-3',
      'subtrack/subscriptions/backup-before-import-4',
      'subtrack/subscriptions/backup-before-import',
    ]);
  });
});
