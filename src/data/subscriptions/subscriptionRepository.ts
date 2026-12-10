import { ZodError } from 'zod';

import { assertValidPayment, parsePayment } from '@/data/payments/payment.schema';
import { migrate, UnsupportedDataVersionError } from '@/data/persistence/migrate';
import { type RecoveryCopy } from '@/data/persistence/recoveryCopy';
import { type KeyValueStorage } from '@/data/storage/keyValueStorage';
import { type IsoDate, toIsoDate } from '@/domain/date/isoDate';
import { isPaid } from '@/domain/payment/payment';
import {
  type InitialPaymentDraft,
  type Payment,
  type PaymentDraft,
} from '@/domain/payment/payment.types';
import {
  checkPayment,
  initialOccurrence,
  PAYMENT_REJECTION_MESSAGES,
  type PaymentRejection,
} from '@/domain/payment/paymentSchedule';
import { canRemoveFromList } from '@/domain/subscription/subscription';
import {
  type Subscription,
  type SubscriptionChanges,
  type SubscriptionInput,
} from '@/domain/subscription/subscription.types';

import { checkDataset, type Dataset, describeDatasetProblems, keptRemovedIds } from './dataset';
import {
  discardSnapshot,
  IMPORT_SNAPSHOT_KEYS,
  LEGACY_IMPORT_BACKUP_KEY,
  occupiedOldestFirst,
  pruneSnapshots,
  readSnapshotSlots,
  saveSnapshot,
} from './importSnapshots';
import {
  assertValidSubscription,
  parseSubscription,
  type PersistedData,
  persistedDataSchema,
  persistedVersionSchema,
  removedSubscriptionIdSchema,
} from './subscription.schema';
import { createSubscriptionMigrations, SUBSCRIPTIONS_DATA_VERSION } from './subscriptionMigrations';

export const SUBSCRIPTIONS_STORAGE_KEY = 'subtrack/subscriptions';
/** Raw copy of unreadable data, kept so a bad load never silently destroys user data. */
export const SUBSCRIPTIONS_BACKUP_KEY = `${SUBSCRIPTIONS_STORAGE_KEY}/backup`;
/** Raw copy of data as it was before a version upgrade, e.g. `subtrack/subscriptions/backup-v1`. */
export const migrationBackupKey = (fromVersion: number) =>
  `${SUBSCRIPTIONS_STORAGE_KEY}/backup-v${fromVersion}`;
const MIGRATION_BACKUP_VERSIONS = Array.from(
  { length: SUBSCRIPTIONS_DATA_VERSION - 1 },
  (_, i) => i + 1,
);

/**
 * Every key this repository writes, main data first (what "clear all data" removes): the data, the
 * damaged-data copy, pre-upgrade copies and the pre-import snapshot history (`importSnapshots.ts`).
 */
export const SUBSCRIPTION_STORAGE_KEYS: readonly string[] = [
  SUBSCRIPTIONS_STORAGE_KEY,
  SUBSCRIPTIONS_BACKUP_KEY,
  ...MIGRATION_BACKUP_VERSIONS.map(migrationBackupKey),
  ...IMPORT_SNAPSHOT_KEYS,
  LEGACY_IMPORT_BACKUP_KEY,
];

/**
 * Stored data an export leaves out. Each count is data the device still holds (or holds a raw copy
 * of) that the backup file will not contain.
 */
export type ExportExclusions = {
  /**
   * Valid payments whose subscription isn't loaded and wasn't removed from the list (deleted
   * earlier, or its record is invalid).
   */
  hiddenPayments: number;
  /** Records in the stored data that failed validation (a raw copy is in the recovery backup). */
  invalidRecords: number;
  /** The stored data couldn't be read at all (a raw copy is in the recovery backup). */
  unreadable: boolean;
  /** Raw recovery copies of subscription data kept on the device (never exported). */
  recoveryCopies: RecoveryCopy[];
};

export type ExportSnapshot = Dataset & { exclusions: ExportExclusions };

export const hasExclusions = (e: ExportExclusions) =>
  e.hiddenPayments > 0 || e.invalidRecords > 0 || e.unreadable || e.recoveryCopies.length > 0;

/** An import's data failed validation; nothing was written. */
export class ImportValidationError extends Error {
  constructor(readonly summary: string) {
    super(`The backup can’t be imported: ${summary}.`);
    this.name = 'ImportValidationError';
  }
}

/** Some stored data couldn't be deleted. `remainingKeys` still hold data. */
export class ClearDataError extends Error {
  constructor(readonly remainingKeys: readonly string[]) {
    super('Some subscription data couldn’t be deleted.');
    this.name = 'ClearDataError';
  }
}

export type LoadIssue =
  /** The stored blob could not be read at all; it was backed up and the list starts empty. */
  | { kind: 'corrupted' }
  /** Some subscription/payment records failed validation and were skipped; the blob was backed up. */
  | { kind: 'invalid-records'; count: number };

export type LoadResult = {
  subscriptions: Subscription[];
  payments: Payment[];
  issues: LoadIssue[];
};

export class SubscriptionNotFoundError extends Error {
  constructor(readonly id: string) {
    super(`Subscription not found: ${id}`);
    this.name = 'SubscriptionNotFoundError';
  }
}

/** Only a cancelled subscription can be removed from the list (an active one is cancelled first). */
export class SubscriptionNotCancelledError extends Error {
  constructor(readonly id: string) {
    super('Only a cancelled subscription can be removed from the list.');
    this.name = 'SubscriptionNotCancelledError';
  }
}

export class PaymentNotFoundError extends Error {
  constructor(readonly id: string) {
    super(`Payment not found: ${id}`);
    this.name = 'PaymentNotFoundError';
  }
}

const describeIssues = (issues: ZodError['issues']) =>
  issues.map((i) => `${i.path.join('.') || 'record'}: ${i.message}`).join('; ');

export class SubscriptionValidationError extends Error {
  constructor(readonly issues: ZodError['issues']) {
    super(`Invalid subscription: ${describeIssues(issues)}`);
    this.name = 'SubscriptionValidationError';
  }
}

export class PaymentValidationError extends Error {
  constructor(readonly issues: ZodError['issues']) {
    super(`Invalid payment: ${describeIssues(issues)}`);
    this.name = 'PaymentValidationError';
  }
}

/** A payment that breaks a business rule (not on the schedule, future-dated, duplicate). */
export class PaymentRejectedError extends Error {
  constructor(readonly reason: PaymentRejection) {
    super(PAYMENT_REJECTION_MESSAGES[reason]);
    this.name = 'PaymentRejectedError';
  }
}

export interface SubscriptionRepository {
  /** Reads subscriptions and payments, recovering from corrupt data where possible. */
  load(): Promise<LoadResult>;
  getById(id: string): Promise<Subscription | undefined>;
  create(input: SubscriptionInput): Promise<Subscription>;
  /** Creates a subscription and its initial payment in one write: both are saved or neither. */
  createWithPayment(
    input: SubscriptionInput,
    initialPayment: InitialPaymentDraft,
  ): Promise<{ subscription: Subscription; payment: Payment }>;
  update(id: string, changes: SubscriptionChanges): Promise<Subscription>;
  /**
   * Permanently deletes the subscription and every payment recorded for it, in one write.
   * (Cancelling is an update and keeps the history.)
   */
  remove(id: string): Promise<void>;
  /**
   * Removes a cancelled subscription from the list but keeps every payment recorded for it, with
   * their snapshots, as history (shown in Insights without the subscription). Its id is kept in
   * `removedSubscriptionIds` while any payment refers to it, and is never reused. Throws
   * `SubscriptionNotCancelledError` for an active subscription. Nothing restores it.
   */
  removeFromList(id: string): Promise<void>;
  recordPayment(subscriptionId: string, draft: PaymentDraft): Promise<Payment>;
  removePayment(id: string): Promise<void>;
  /** The data a backup contains (as `load` shows it) and what stored data it leaves out. */
  exportSnapshot(): Promise<ExportSnapshot>;
  /**
   * Replaces all subscriptions and payments (import). The data is fully validated first
   * (`ImportValidationError`, nothing written); the replaced raw data is saved as the newest
   * pre-import snapshot, then the new data is written in one write, then snapshots beyond the
   * history are pruned. If the snapshot can't be saved (`ImportSnapshotError`) nothing is written;
   * if the data can't be written the snapshot is discarded again (putting back any copy it
   * replaced), so every earlier copy is kept.
   */
  replaceAll(dataset: Dataset): Promise<Dataset>;
  /**
   * Deletes the stored data and every recovery copy. Throws `ClearDataError` listing what is
   * left if any removal fails (the main data is removed first; if that fails, nothing else is).
   */
  clearAll(): Promise<void>;
}

type RepositoryOptions = {
  now?: () => Date;
  generateId?: () => string;
};

function defaultId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function validateSubscription(record: unknown): Subscription {
  try {
    return assertValidSubscription(record);
  } catch (error) {
    if (error instanceof ZodError) throw new SubscriptionValidationError(error.issues);
    throw error;
  }
}

function validatePayment(record: unknown): Payment {
  try {
    return assertValidPayment(record);
  } catch (error) {
    if (error instanceof ZodError) throw new PaymentValidationError(error.issues);
    throw error;
  }
}

/** Everything stored: what a write must keep. */
type Collections = Dataset;

const EMPTY: Collections = { subscriptions: [], payments: [], removedSubscriptionIds: [] };

/**
 * Subscriptions and their payments, stored as one versioned JSON envelope under a single key, so
 * related changes (a subscription with its initial payment) are written atomically.
 * Every operation runs through a queue, so concurrent writes can't overwrite each other — which is
 * also what makes the duplicate-payment check race-free.
 */
export function createSubscriptionRepository(
  storage: KeyValueStorage,
  { now = () => new Date(), generateId = defaultId }: RepositoryOptions = {},
): SubscriptionRepository {
  let queue: Promise<unknown> = Promise.resolve();
  const today = (): IsoDate => toIsoDate(now());

  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  }

  async function backUp(raw: string): Promise<void> {
    if ((await storage.getItem(SUBSCRIPTIONS_BACKUP_KEY)) !== raw) {
      await storage.setItem(SUBSCRIPTIONS_BACKUP_KEY, raw);
    }
  }

  async function write({
    subscriptions,
    payments,
    removedSubscriptionIds,
  }: Collections): Promise<void> {
    const envelope: PersistedData = {
      version: SUBSCRIPTIONS_DATA_VERSION,
      subscriptions,
      payments,
      // A removed id that no payment refers to any more carries nothing: it is dropped.
      removedSubscriptionIds: keptRemovedIds(removedSubscriptionIds, payments),
    };
    await storage.setItem(SUBSCRIPTIONS_STORAGE_KEY, JSON.stringify(envelope));
  }

  /**
   * `result` is what callers see; `stored` is what a following write must keep. They differ only
   * by payments whose subscription is neither loaded nor removed from the list: hidden from
   * callers but always kept in storage.
   */
  async function read(): Promise<{ result: LoadResult; stored: Collections }> {
    const loaded = (result: LoadResult, stored: Collections) => ({ result, stored });
    const raw = await storage.getItem(SUBSCRIPTIONS_STORAGE_KEY);
    if (raw === null) return loaded({ subscriptions: [], payments: [], issues: [] }, EMPTY);

    let envelope: {
      subscriptions: unknown[];
      payments: unknown[];
      removedSubscriptionIds: unknown[];
    };
    let upgradedFrom: number | null = null;
    try {
      const data: unknown = JSON.parse(raw);
      const { version } = persistedVersionSchema.parse(data);
      const migrations = createSubscriptionMigrations({ today: today() });
      envelope = persistedDataSchema.parse(
        migrate(data, version, SUBSCRIPTIONS_DATA_VERSION, migrations),
      );
      if (version < SUBSCRIPTIONS_DATA_VERSION) upgradedFrom = version;
    } catch (error) {
      // Newer data than this build understands: refuse rather than risk overwriting it.
      if (error instanceof UnsupportedDataVersionError) throw error;
      await backUp(raw);
      return loaded({ subscriptions: [], payments: [], issues: [{ kind: 'corrupted' }] }, EMPTY);
    }

    const subscriptions = uniqueById(envelope.subscriptions.map(parseSubscription));
    const validPayments = withoutDuplicatePaid(uniqueById(envelope.payments.map(parsePayment)));
    const ids = new Set(subscriptions.map((s) => s.id));
    // An entry that isn't an id, repeats one, or names a loaded subscription is invalid.
    const removedIds = new Set<string>();
    for (const entry of envelope.removedSubscriptionIds) {
      const parsed = removedSubscriptionIdSchema.safeParse(entry);
      if (parsed.success && !ids.has(parsed.data)) removedIds.add(parsed.data);
    }
    const invalid =
      envelope.subscriptions.length +
      envelope.payments.length +
      envelope.removedSubscriptionIds.length -
      subscriptions.length -
      validPayments.length -
      removedIds.size;
    // Payments of loaded subscriptions, and of subscriptions removed from the list (kept as
    // history), are shown. Other unmatched ones — left by deletions made before deleting removed
    // payments, or belonging to a subscription record that failed validation — are hidden but
    // never deleted here: a load can't tell those cases apart, so payments leave storage only
    // through an explicit delete (`remove`, `removePayment`).
    const payments = validPayments.filter(
      (p) => ids.has(p.subscriptionId) || removedIds.has(p.subscriptionId),
    );
    const stored: Collections = {
      subscriptions,
      payments: validPayments,
      removedSubscriptionIds: keptRemovedIds(removedIds, validPayments),
    };

    if (upgradedFrom !== null) {
      // Keep the pre-upgrade data, then persist the upgrade once, so it isn't recomputed (with a
      // different "today") on every launch.
      await storage.setItem(migrationBackupKey(upgradedFrom), raw);
      await write(stored);
    }
    if (invalid > 0) {
      await backUp(raw);
      const issues: LoadIssue[] = [{ kind: 'invalid-records', count: invalid }];
      return loaded({ subscriptions, payments, issues }, stored);
    }
    return loaded({ subscriptions, payments, issues: [] }, stored);
  }

  /**
   * Read for a mutation, keeping everything that must survive the write. (After a corrupted load
   * this is empty: the raw data was backed up and reported, and the next write replaces it.)
   */
  async function readForWrite(): Promise<Collections> {
    return (await read()).stored;
  }

  function uniqueId({ subscriptions, payments }: Collections): string {
    // Every payment's subscription id is reserved too (hidden payments, and those of subscriptions
    // removed from the list), so a new subscription never inherits another's history.
    const ids = new Set([
      ...[...subscriptions, ...payments].map((record) => record.id),
      ...payments.map((payment) => payment.subscriptionId),
    ]);
    let id = generateId();
    while (ids.has(id)) id = generateId();
    return id;
  }

  function newSubscription(input: SubscriptionInput, data: Collections): Subscription {
    const timestamp = now().toISOString();
    const subscription = validateSubscription({
      ...input,
      id: uniqueId(data),
      // Placeholder until the input is known to be valid; replaced below.
      paymentsTrackedFrom: input.anchorDate,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const { anchorDate, billingCycle } = subscription;
    return {
      ...subscription,
      paymentsTrackedFrom: initialOccurrence(anchorDate, billingCycle, today()),
    };
  }

  function newPayment(subscription: Subscription, draft: PaymentDraft, data: Collections): Payment {
    const timestamp = now().toISOString();
    const payment = validatePayment({
      ...draft,
      id: uniqueId(data),
      subscriptionId: subscription.id,
      subscriptionName: subscription.name,
      category: subscription.category,
      currency: subscription.currency,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const rejection = checkPayment(subscription, data.payments, payment, today());
    if (rejection) throw new PaymentRejectedError(rejection);
    return payment;
  }

  async function listRecoveryCopies(): Promise<RecoveryCopy[]> {
    const copies: RecoveryCopy[] = [];
    if ((await storage.getItem(SUBSCRIPTIONS_BACKUP_KEY)) !== null) {
      copies.push({ kind: 'damaged-data' });
    }
    for (const fromVersion of MIGRATION_BACKUP_VERSIONS) {
      if ((await storage.getItem(migrationBackupKey(fromVersion))) !== null) {
        copies.push({ kind: 'pre-upgrade', fromVersion });
      }
    }
    const takenAt: (string | null)[] = occupiedOldestFirst(await readSnapshotSlots(storage))
      .reverse()
      .map((slot) => slot.snapshot?.takenAt ?? null);
    // The legacy single copy is older than any snapshot and has no recorded time.
    if ((await storage.getItem(LEGACY_IMPORT_BACKUP_KEY)) !== null) takenAt.push(null);
    if (takenAt.length > 0) copies.push({ kind: 'pre-import', takenAt });
    return copies;
  }

  return {
    load: () => exclusive(async () => (await read()).result),

    getById: (id) =>
      exclusive(async () => (await read()).result.subscriptions.find((s) => s.id === id)),

    create: (input) =>
      exclusive(async () => {
        const data = await readForWrite();
        const subscription = newSubscription(input, data);
        await write({ ...data, subscriptions: [...data.subscriptions, subscription] });
        return subscription;
      }),

    createWithPayment: (input, initialPayment) =>
      exclusive(async () => {
        const data = await readForWrite();
        const subscription = newSubscription(input, data);
        const withSubscription = { ...data, subscriptions: [...data.subscriptions, subscription] };
        // The initial payment always covers the occurrence tracking starts from.
        const draft = { ...initialPayment, dueDate: subscription.paymentsTrackedFrom };
        const payment = newPayment(subscription, draft, withSubscription);
        await write({ ...withSubscription, payments: [...data.payments, payment] });
        return { subscription, payment };
      }),

    update: (id, changes) =>
      exclusive(async () => {
        const data = await readForWrite();
        const existing = data.subscriptions.find((s) => s.id === id);
        if (!existing) throw new SubscriptionNotFoundError(id);
        const updated = validateSubscription({
          ...existing,
          ...changes,
          id,
          paymentsTrackedFrom: existing.paymentsTrackedFrom,
          createdAt: existing.createdAt,
          updatedAt: now().toISOString(),
        });
        // Payments keep their own amount/name/category snapshots: editing never rewrites history.
        await write({
          ...data,
          subscriptions: data.subscriptions.map((s) => (s.id === id ? updated : s)),
        });
        return updated;
      }),

    remove: (id) =>
      exclusive(async () => {
        const data = await readForWrite();
        if (!data.subscriptions.some((s) => s.id === id)) throw new SubscriptionNotFoundError(id);
        // One envelope write: the subscription and its payments go together or not at all.
        await write({
          ...data,
          subscriptions: data.subscriptions.filter((s) => s.id !== id),
          payments: data.payments.filter((p) => p.subscriptionId !== id),
        });
      }),

    removeFromList: (id) =>
      exclusive(async () => {
        const data = await readForWrite();
        const subscription = data.subscriptions.find((s) => s.id === id);
        if (!subscription) throw new SubscriptionNotFoundError(id);
        if (!canRemoveFromList(subscription)) throw new SubscriptionNotCancelledError(id);
        // One envelope write: the record goes, its payments stay, reachable through the id.
        await write({
          subscriptions: data.subscriptions.filter((s) => s.id !== id),
          payments: data.payments,
          removedSubscriptionIds: [...data.removedSubscriptionIds, id],
        });
      }),

    recordPayment: (subscriptionId, draft) =>
      exclusive(async () => {
        const data = await readForWrite();
        const subscription = data.subscriptions.find((s) => s.id === subscriptionId);
        if (!subscription) throw new SubscriptionNotFoundError(subscriptionId);
        const payment = newPayment(subscription, draft, data);
        await write({ ...data, payments: [...data.payments, payment] });
        return payment;
      }),

    removePayment: (id) =>
      exclusive(async () => {
        const data = await readForWrite();
        if (!data.payments.some((p) => p.id === id)) throw new PaymentNotFoundError(id);
        await write({ ...data, payments: data.payments.filter((p) => p.id !== id) });
      }),

    exportSnapshot: () =>
      exclusive(async () => {
        const { result, stored } = await read();
        const invalid = result.issues.find((i) => i.kind === 'invalid-records');
        const recoveryCopies = await listRecoveryCopies();
        return {
          subscriptions: result.subscriptions,
          payments: result.payments,
          removedSubscriptionIds: stored.removedSubscriptionIds,
          exclusions: {
            hiddenPayments: stored.payments.length - result.payments.length,
            invalidRecords: invalid?.kind === 'invalid-records' ? invalid.count : 0,
            unreadable: result.issues.some((i) => i.kind === 'corrupted'),
            recoveryCopies,
          },
        };
      }),

    replaceAll: (dataset) =>
      exclusive(async () => {
        const check = checkDataset(
          dataset.subscriptions,
          dataset.payments,
          dataset.removedSubscriptionIds,
        );
        if (!check.ok) throw new ImportValidationError(describeDatasetProblems(check.problems));
        // Raw copy, read without parsing: also keeps data this version can't read.
        const previous = await storage.getItem(SUBSCRIPTIONS_STORAGE_KEY);
        const saved =
          previous === null
            ? null
            : await saveSnapshot(storage, previous, {
                id: generateId(),
                takenAt: now().toISOString(),
              });
        try {
          await write(check.dataset);
        } catch (error) {
          // The data wasn't replaced, so this snapshot isn't needed: earlier copies are untouched.
          if (saved) await discardSnapshot(storage, saved).catch(() => undefined);
          throw error;
        }
        await pruneSnapshots(storage);
        return check.dataset;
      }),

    clearAll: () =>
      exclusive(async () => {
        try {
          await storage.removeItem(SUBSCRIPTIONS_STORAGE_KEY);
        } catch {
          throw new ClearDataError(SUBSCRIPTION_STORAGE_KEYS);
        }
        const remaining: string[] = [];
        for (const key of SUBSCRIPTION_STORAGE_KEYS.slice(1)) {
          try {
            await storage.removeItem(key);
          } catch {
            remaining.push(key);
          }
        }
        if (remaining.length > 0) throw new ClearDataError(remaining);
      }),
  };
}

function uniqueById<T extends { id: string }>(records: readonly (T | null)[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const record of records) {
    if (record && !seen.has(record.id)) {
      seen.add(record.id);
      unique.push(record);
    }
  }
  return unique;
}

/** Stored data can only break the one-success-per-occurrence rule if it was tampered with. */
function withoutDuplicatePaid(payments: readonly Payment[]): Payment[] {
  const settled = new Set<string>();
  return payments.filter((payment) => {
    if (!isPaid(payment)) return true;
    const key = `${payment.subscriptionId}|${payment.dueDate}`;
    if (settled.has(key)) return false;
    settled.add(key);
    return true;
  });
}
