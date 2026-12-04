import { ZodError } from 'zod';

import { migrate, UnsupportedDataVersionError } from '@/data/persistence/migrate';
import { type KeyValueStorage } from '@/data/storage/keyValueStorage';
import {
  type Subscription,
  type SubscriptionChanges,
  type SubscriptionInput,
} from '@/domain/subscription/subscription.types';

import {
  assertValidSubscription,
  parseSubscription,
  type PersistedSubscriptions,
  persistedSubscriptionsSchema,
} from './subscription.schema';
import { SUBSCRIPTIONS_DATA_VERSION, subscriptionMigrations } from './subscriptionMigrations';

export const SUBSCRIPTIONS_STORAGE_KEY = 'subtrack/subscriptions';
/** Raw copy of unreadable data, kept so a bad load never silently destroys user data. */
export const SUBSCRIPTIONS_BACKUP_KEY = `${SUBSCRIPTIONS_STORAGE_KEY}/backup`;

export type LoadIssue =
  /** The stored blob could not be read at all; it was backed up and the list starts empty. */
  | { kind: 'corrupted' }
  /** Some records failed validation and were skipped; the original blob was backed up. */
  | { kind: 'invalid-records'; count: number };

export type LoadResult = { subscriptions: Subscription[]; issues: LoadIssue[] };

export class SubscriptionNotFoundError extends Error {
  constructor(readonly id: string) {
    super(`Subscription not found: ${id}`);
    this.name = 'SubscriptionNotFoundError';
  }
}

export class SubscriptionValidationError extends Error {
  constructor(readonly issues: ZodError['issues']) {
    super(
      `Invalid subscription: ${issues.map((i) => `${i.path.join('.') || 'record'}: ${i.message}`).join('; ')}`,
    );
    this.name = 'SubscriptionValidationError';
  }
}

export interface SubscriptionRepository {
  /** Reads all subscriptions, recovering from corrupt data where possible. */
  load(): Promise<LoadResult>;
  getById(id: string): Promise<Subscription | undefined>;
  create(input: SubscriptionInput): Promise<Subscription>;
  update(id: string, changes: SubscriptionChanges): Promise<Subscription>;
  remove(id: string): Promise<void>;
}

type RepositoryOptions = {
  now?: () => Date;
  generateId?: () => string;
};

function defaultId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function validate(record: unknown): Subscription {
  try {
    return assertValidSubscription(record);
  } catch (error) {
    if (error instanceof ZodError) throw new SubscriptionValidationError(error.issues);
    throw error;
  }
}

/**
 * Subscriptions stored as one versioned JSON envelope under a single key.
 * Every operation runs through a queue, so concurrent writes can't overwrite each other.
 */
export function createSubscriptionRepository(
  storage: KeyValueStorage,
  { now = () => new Date(), generateId = defaultId }: RepositoryOptions = {},
): SubscriptionRepository {
  let queue: Promise<unknown> = Promise.resolve();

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

  async function read(): Promise<LoadResult> {
    const raw = await storage.getItem(SUBSCRIPTIONS_STORAGE_KEY);
    if (raw === null) return { subscriptions: [], issues: [] };

    let records: unknown[];
    try {
      const envelope = persistedSubscriptionsSchema.parse(JSON.parse(raw));
      const migrated = persistedSubscriptionsSchema.parse(
        migrate(envelope, envelope.version, SUBSCRIPTIONS_DATA_VERSION, subscriptionMigrations),
      );
      records = migrated.subscriptions;
    } catch (error) {
      // Newer data than this build understands: refuse rather than risk overwriting it.
      if (error instanceof UnsupportedDataVersionError) throw error;
      await backUp(raw);
      return { subscriptions: [], issues: [{ kind: 'corrupted' }] };
    }

    const seen = new Set<string>();
    const subscriptions: Subscription[] = [];
    for (const record of records) {
      const parsed = parseSubscription(record);
      if (parsed && !seen.has(parsed.id)) {
        seen.add(parsed.id);
        subscriptions.push(parsed);
      }
    }

    const invalid = records.length - subscriptions.length;
    if (invalid > 0) {
      await backUp(raw);
      return { subscriptions, issues: [{ kind: 'invalid-records', count: invalid }] };
    }
    return { subscriptions, issues: [] };
  }

  async function write(subscriptions: Subscription[]): Promise<void> {
    const envelope: PersistedSubscriptions = { version: SUBSCRIPTIONS_DATA_VERSION, subscriptions };
    await storage.setItem(SUBSCRIPTIONS_STORAGE_KEY, JSON.stringify(envelope));
  }

  return {
    load: () => exclusive(read),

    getById: (id) => exclusive(async () => (await read()).subscriptions.find((s) => s.id === id)),

    create: (input) =>
      exclusive(async () => {
        const { subscriptions } = await read();
        const ids = new Set(subscriptions.map((s) => s.id));
        let id = generateId();
        while (ids.has(id)) id = generateId();
        const timestamp = now().toISOString();
        const created = validate({ ...input, id, createdAt: timestamp, updatedAt: timestamp });
        await write([...subscriptions, created]);
        return created;
      }),

    update: (id, changes) =>
      exclusive(async () => {
        const { subscriptions } = await read();
        const existing = subscriptions.find((s) => s.id === id);
        if (!existing) throw new SubscriptionNotFoundError(id);
        const updated = validate({
          ...existing,
          ...changes,
          id,
          createdAt: existing.createdAt,
          updatedAt: now().toISOString(),
        });
        await write(subscriptions.map((s) => (s.id === id ? updated : s)));
        return updated;
      }),

    remove: (id) =>
      exclusive(async () => {
        const { subscriptions } = await read();
        if (!subscriptions.some((s) => s.id === id)) throw new SubscriptionNotFoundError(id);
        await write(subscriptions.filter((s) => s.id !== id));
      }),
  };
}
