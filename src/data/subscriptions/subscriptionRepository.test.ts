import { UnsupportedDataVersionError } from '@/data/persistence/migrate';
import { createMemoryKeyValueStorage } from '@/data/storage/memoryKeyValueStorage';
import { buildSubscription, buildSubscriptionInput } from '@/test/subscriptionFixtures';

import {
  createSubscriptionRepository,
  SUBSCRIPTIONS_BACKUP_KEY,
  SUBSCRIPTIONS_STORAGE_KEY,
  SubscriptionNotFoundError,
  SubscriptionValidationError,
} from './subscriptionRepository';

const NOW = new Date('2026-04-01T10:00:00.000Z');

function setup(initial: Record<string, string> = {}) {
  const storage = createMemoryKeyValueStorage(initial);
  let counter = 0;
  const repository = createSubscriptionRepository(storage, {
    now: () => NOW,
    generateId: () => `id-${++counter}`,
  });
  const stored = () => {
    const raw = storage.snapshot()[SUBSCRIPTIONS_STORAGE_KEY];
    return raw === undefined ? undefined : JSON.parse(raw);
  };
  return { storage, repository, stored };
}

const envelope = (subscriptions: unknown[], version = 1) =>
  JSON.stringify({ version, subscriptions });

describe('subscription repository — CRUD', () => {
  it('starts empty when nothing is stored', async () => {
    const { repository } = setup();
    await expect(repository.load()).resolves.toEqual({ subscriptions: [], issues: [] });
  });

  it('creates a record with id and timestamps, persisted in a versioned envelope', async () => {
    const { repository, stored } = setup();
    const created = await repository.create(buildSubscriptionInput());

    expect(created).toEqual({
      ...buildSubscriptionInput(),
      id: 'id-1',
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    expect(stored()).toEqual({ version: 1, subscriptions: [created] });
  });

  it('reads records back by id and in full', async () => {
    const { repository } = setup();
    const a = await repository.create(buildSubscriptionInput({ name: 'A' }));
    const b = await repository.create(buildSubscriptionInput({ name: 'B' }));

    await expect(repository.getById(b.id)).resolves.toEqual(b);
    await expect(repository.getById('missing')).resolves.toBeUndefined();
    expect((await repository.load()).subscriptions).toEqual([a, b]);
  });

  it('updates fields, preserving id and createdAt and bumping updatedAt', async () => {
    const storage = createMemoryKeyValueStorage({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([buildSubscription()]),
    });
    const repository = createSubscriptionRepository(storage, { now: () => NOW });

    const updated = await repository.update('sub-1', { amount: 79900, status: 'cancelled' });

    expect(updated).toEqual(
      buildSubscription({ amount: 79900, status: 'cancelled', updatedAt: NOW.toISOString() }),
    );
    expect((await repository.load()).subscriptions).toEqual([updated]);
  });

  it('removes records', async () => {
    const { repository } = setup();
    const a = await repository.create(buildSubscriptionInput({ name: 'A' }));
    const b = await repository.create(buildSubscriptionInput({ name: 'B' }));

    await repository.remove(a.id);

    expect((await repository.load()).subscriptions).toEqual([b]);
  });

  it('throws not-found for unknown ids on update and remove', async () => {
    const { repository } = setup();
    await expect(repository.update('nope', { amount: 1 })).rejects.toBeInstanceOf(
      SubscriptionNotFoundError,
    );
    await expect(repository.remove('nope')).rejects.toBeInstanceOf(SubscriptionNotFoundError);
  });

  it('regenerates an id that collides with an existing one', async () => {
    const storage = createMemoryKeyValueStorage();
    const ids = ['dup', 'dup', 'fresh'];
    const repository = createSubscriptionRepository(storage, {
      now: () => NOW,
      generateId: () => ids.shift() ?? 'x',
    });
    await repository.create(buildSubscriptionInput());
    const second = await repository.create(buildSubscriptionInput());
    expect(second.id).toBe('fresh');
  });
});

describe('subscription repository — validation before persistence', () => {
  it('rejects invalid input on create without writing', async () => {
    const { repository, stored } = setup();
    await expect(
      repository.create(buildSubscriptionInput({ amount: 12.5, anchorDate: '2026-02-30' })),
    ).rejects.toBeInstanceOf(SubscriptionValidationError);
    expect(stored()).toBeUndefined();
  });

  it('rejects invalid changes on update and keeps the stored record', async () => {
    const { repository } = setup();
    const created = await repository.create(buildSubscriptionInput());
    await expect(repository.update(created.id, { name: '' })).rejects.toBeInstanceOf(
      SubscriptionValidationError,
    );
    await expect(repository.getById(created.id)).resolves.toEqual(created);
  });

  it('cannot overwrite id or createdAt through changes', async () => {
    const { repository } = setup();
    const created = await repository.create(buildSubscriptionInput());
    const updated = await repository.update(created.id, {
      ...({ id: 'hijack', createdAt: '2000-01-01T00:00:00.000Z' } as object),
      name: 'Renamed',
    });
    expect(updated.id).toBe(created.id);
    expect(updated.createdAt).toBe(created.createdAt);
  });
});

describe('subscription repository — corrupted or invalid stored data', () => {
  it.each([
    ['unparseable JSON', '{not json'],
    ['wrong envelope shape', JSON.stringify({ items: [] })],
    ['bare array', JSON.stringify([buildSubscription()])],
    ['version 0 without a migration', envelope([], 0)],
  ])('recovers from %s: starts empty and backs up the raw data', async (_label, raw) => {
    const { repository, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });

    await expect(repository.load()).resolves.toEqual({
      subscriptions: [],
      issues: [{ kind: 'corrupted' }],
    });
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBe(raw);
    // The original is untouched until the next successful write.
    expect(storage.snapshot()[SUBSCRIPTIONS_STORAGE_KEY]).toBe(raw);
  });

  it('keeps valid records, skips invalid and duplicate ones, and backs up the original', async () => {
    const good = buildSubscription({ id: 'good' });
    const raw = envelope([
      good,
      { ...buildSubscription({ id: 'bad' }), amount: 'lots' },
      'garbage',
      { ...good, name: 'Duplicate id' },
    ]);
    const { repository, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });

    await expect(repository.load()).resolves.toEqual({
      subscriptions: [good],
      issues: [{ kind: 'invalid-records', count: 3 }],
    });
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBe(raw);
  });

  it('lets the user continue after corruption; the next write replaces the bad data', async () => {
    const { repository, stored, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: '{bad' });
    const created = await repository.create(buildSubscriptionInput());

    expect(stored()).toEqual({ version: 1, subscriptions: [created] });
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBe('{bad');
  });

  it('refuses to read or write data from a newer app version', async () => {
    const raw = envelope([buildSubscription()], 99);
    const { repository, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });

    await expect(repository.load()).rejects.toBeInstanceOf(UnsupportedDataVersionError);
    await expect(repository.create(buildSubscriptionInput())).rejects.toBeInstanceOf(
      UnsupportedDataVersionError,
    );
    expect(storage.snapshot()[SUBSCRIPTIONS_STORAGE_KEY]).toBe(raw);
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBeUndefined();
  });
});

describe('subscription repository — concurrency', () => {
  it('serialises concurrent writes so none are lost', async () => {
    const { repository } = setup();
    await Promise.all(
      ['A', 'B', 'C', 'D'].map((name) => repository.create(buildSubscriptionInput({ name }))),
    );
    const names = (await repository.load()).subscriptions.map((s) => s.name);
    expect(names).toEqual(['A', 'B', 'C', 'D']);
  });

  it('keeps processing after a failed operation', async () => {
    const { repository } = setup();
    const failed = repository.remove('missing');
    const created = repository.create(buildSubscriptionInput());
    await expect(failed).rejects.toBeInstanceOf(SubscriptionNotFoundError);
    await expect(created).resolves.toMatchObject({ name: 'Netflix' });
  });
});
