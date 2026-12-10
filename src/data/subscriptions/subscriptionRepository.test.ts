import { UnsupportedDataVersionError } from '@/data/persistence/migrate';
import { createMemoryKeyValueStorage } from '@/data/storage/memoryKeyValueStorage';
import { buildFailedPayment, buildPaidPayment, buildPaymentDraft } from '@/test/paymentFixtures';
import { buildSubscription, buildSubscriptionInput } from '@/test/subscriptionFixtures';

import {
  createSubscriptionRepository,
  migrationBackupKey,
  PaymentNotFoundError,
  PaymentRejectedError,
  PaymentValidationError,
  SUBSCRIPTIONS_BACKUP_KEY,
  SUBSCRIPTIONS_STORAGE_KEY,
  ImportValidationError,
  SubscriptionNotCancelledError,
  SubscriptionNotFoundError,
  SubscriptionValidationError,
} from './subscriptionRepository';
import { SUBSCRIPTIONS_DATA_VERSION } from './subscriptionMigrations';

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

const envelope = (
  subscriptions: unknown[],
  version = SUBSCRIPTIONS_DATA_VERSION,
  payments: unknown[] = [],
  removedSubscriptionIds: unknown[] = [],
) => JSON.stringify({ version, subscriptions, payments, removedSubscriptionIds });

describe('subscription repository — CRUD', () => {
  it('starts empty when nothing is stored', async () => {
    const { repository } = setup();
    await expect(repository.load()).resolves.toEqual({
      subscriptions: [],
      payments: [],
      issues: [],
    });
  });

  it('creates a record with id and timestamps, persisted in a versioned envelope', async () => {
    const { repository, stored } = setup();
    const created = await repository.create(buildSubscriptionInput());

    expect(created).toEqual({
      ...buildSubscriptionInput(),
      id: 'id-1',
      // The current billing period's occurrence (7 Mar for a 7th-of-month plan on 1 Apr).
      paymentsTrackedFrom: '2026-03-07',
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    expect(stored()).toEqual({
      version: 4,
      subscriptions: [created],
      payments: [],
      removedSubscriptionIds: [],
    });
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
      payments: [],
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
      payments: [],
      issues: [{ kind: 'invalid-records', count: 3 }],
    });
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBe(raw);
  });

  it('lets the user continue after corruption; the next write replaces the bad data', async () => {
    const { repository, stored, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: '{bad' });
    const created = await repository.create(buildSubscriptionInput());

    expect(stored()).toEqual({
      version: 4,
      subscriptions: [created],
      payments: [],
      removedSubscriptionIds: [],
    });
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

/** A v1 record (before payment tracking and currencies): no `paymentsTrackedFrom` or `currency`. */
function v1Record(overrides: Record<string, unknown> = {}) {
  const { paymentsTrackedFrom: _omitted, currency: _none, ...record } = buildSubscription();
  return { ...record, ...overrides };
}

const v1Envelope = (subscriptions: unknown[]) => JSON.stringify({ version: 1, subscriptions });

describe('subscription repository — v1 → v2 upgrade', () => {
  it('keeps every subscription, starts an empty history and persists the upgrade', async () => {
    const raw = v1Envelope([v1Record({ id: 'a' }), v1Record({ id: 'b', status: 'cancelled' })]);
    const { repository, stored } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });

    const { subscriptions, payments, issues } = await repository.load();

    // 1 Apr: tracking starts at the next upcoming occurrence (7 Apr) — nothing overdue, no backfill.
    expect(subscriptions).toEqual([
      { ...v1Record({ id: 'a' }), paymentsTrackedFrom: '2026-04-07', currency: 'INR' },
      {
        ...v1Record({ id: 'b', status: 'cancelled' }),
        paymentsTrackedFrom: '2026-04-07',
        currency: 'INR',
      },
    ]);
    expect(payments).toEqual([]);
    expect(issues).toEqual([]);
    expect(stored()).toEqual({
      version: 4,
      subscriptions,
      payments: [],
      removedSubscriptionIds: [],
    });
  });

  it('backs up the v1 data before writing v2', async () => {
    const raw = v1Envelope([v1Record()]);
    const { repository, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });
    await repository.load();

    expect(storage.snapshot()[migrationBackupKey(1)]).toBe(raw);
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBeUndefined();
  });

  it('upgrades once: later launches neither re-migrate nor move the tracking start', async () => {
    const raw = v1Envelope([v1Record()]);
    const storage = createMemoryKeyValueStorage({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });
    const first = createSubscriptionRepository(storage, { now: () => NOW });
    const [migrated] = (await first.load()).subscriptions;

    const muchLater = createSubscriptionRepository(storage, {
      now: () => new Date('2026-09-01T10:00:00.000Z'),
    });
    expect((await muchLater.load()).subscriptions).toEqual([migrated]);
    expect(storage.snapshot()[migrationBackupKey(1)]).toBe(raw);
  });

  it('keeps valid records and backs up invalid ones while upgrading', async () => {
    const raw = v1Envelope([v1Record({ id: 'good' }), v1Record({ id: 'bad', amount: 'lots' })]);
    const { repository, storage, stored } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });

    const { subscriptions, issues } = await repository.load();
    expect(subscriptions.map((s) => s.id)).toEqual(['good']);
    expect(issues).toEqual([{ kind: 'invalid-records', count: 1 }]);
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBe(raw);
    expect(storage.snapshot()[migrationBackupKey(1)]).toBe(raw);
    expect(stored().subscriptions).toHaveLength(1);
  });
});

describe('subscription repository — v2 → v3 upgrade (currencies)', () => {
  const withoutCurrency = <T extends { currency: unknown }>({ currency: _c, ...rest }: T) => rest;
  const v2Subscription = withoutCurrency(buildSubscription({ id: 's', amount: 129900 }));
  const v2Paid = withoutCurrency(buildPaidPayment({ id: 'p', subscriptionId: 's' }));
  const v2Failed = withoutCurrency(
    buildFailedPayment({ id: 'f', subscriptionId: 's', dueDate: '2026-02-07' }),
  );
  const v2Raw = JSON.stringify({
    version: 2,
    subscriptions: [v2Subscription],
    payments: [v2Paid, v2Failed],
  });

  it('marks existing subscriptions and payments as INR, keeps amounts and persists once', async () => {
    const { repository, storage, stored } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: v2Raw });

    const { subscriptions, payments, issues } = await repository.load();
    expect(subscriptions).toEqual([{ ...v2Subscription, currency: 'INR' }]);
    expect(payments).toEqual([
      { ...v2Paid, currency: 'INR' },
      { ...v2Failed, currency: 'INR' },
    ]);
    expect(issues).toEqual([]);
    expect(stored()).toEqual({ version: 4, subscriptions, payments, removedSubscriptionIds: [] });
    expect(storage.snapshot()[migrationBackupKey(2)]).toBe(v2Raw);
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBeUndefined();
  });

  it('discloses and clears the pre-upgrade copy', async () => {
    const { repository, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: v2Raw });
    await repository.load();
    expect((await repository.exportSnapshot()).exclusions.recoveryCopies).toEqual([
      { kind: 'pre-upgrade', fromVersion: 2 },
    ]);
    await repository.clearAll();
    expect(storage.snapshot()[migrationBackupKey(2)]).toBeUndefined();
  });

  it('backs up records the upgrade can’t make valid', async () => {
    const raw = JSON.stringify({
      version: 2,
      subscriptions: [v2Subscription, { ...v2Subscription, id: 't', currency: 'XYZ' }],
      payments: [],
    });
    const { repository, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });
    const { subscriptions, issues } = await repository.load();
    expect(subscriptions.map((s) => s.id)).toEqual(['s']);
    expect(issues).toEqual([{ kind: 'invalid-records', count: 1 }]);
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBe(raw);
  });
});

describe('subscription repository — v3 → v4 upgrade (removed subscriptions)', () => {
  const subscription = buildSubscription({ id: 's', currency: 'USD' });
  const paid = buildPaidPayment({ id: 'p', subscriptionId: 's', currency: 'USD' });
  const orphan = buildPaidPayment({ id: 'o', subscriptionId: 'deleted-long-ago' });
  const v3Raw = JSON.stringify({
    version: 3,
    subscriptions: [subscription],
    payments: [paid, orphan],
  });

  it('adds an empty removed list, keeps every record and persists once', async () => {
    const { repository, storage, stored } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: v3Raw });

    expect(await repository.load()).toEqual({
      subscriptions: [subscription],
      // Payments without a subscription stay hidden, exactly as before.
      payments: [paid],
      issues: [],
    });
    expect(stored()).toEqual({
      version: 4,
      subscriptions: [subscription],
      payments: [paid, orphan],
      removedSubscriptionIds: [],
    });
    expect(storage.snapshot()[migrationBackupKey(3)]).toBe(v3Raw);

    const upgraded = storage.snapshot()[SUBSCRIPTIONS_STORAGE_KEY];
    await repository.load();
    expect(storage.snapshot()[SUBSCRIPTIONS_STORAGE_KEY]).toBe(upgraded);
  });
});

describe('subscription repository — payments', () => {
  it('records payments in their subscription’s currency', async () => {
    const { repository } = setup();
    const subscription = await repository.create(
      buildSubscriptionInput({ currency: 'USD', amount: 1599 }),
    );
    const payment = await repository.recordPayment(
      subscription.id,
      buildPaymentDraft({ dueDate: subscription.paymentsTrackedFrom, amount: 1599 }),
    );
    expect(payment.currency).toBe('USD');
    // Changing the subscription's currency later never rewrites recorded payments.
    await repository.update(subscription.id, { currency: 'EUR', amount: 1499 });
    expect((await repository.load()).payments).toEqual([payment]);
  });

  it('creates a subscription and its initial payment in one write', async () => {
    const { repository, stored } = setup();
    const { subscription, payment } = await repository.createWithPayment(buildSubscriptionInput(), {
      status: 'paid',
      paidOn: '2026-03-08',
      amount: 64900,
    });

    expect(payment).toEqual({
      id: 'id-2',
      subscriptionId: subscription.id,
      dueDate: subscription.paymentsTrackedFrom, // 7 Mar: the current period's occurrence
      amount: 64900,
      currency: 'INR',
      subscriptionName: 'Netflix',
      category: 'entertainment',
      status: 'paid',
      paidOn: '2026-03-08',
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    expect(stored()).toEqual({
      version: 4,
      subscriptions: [subscription],
      payments: [payment],
      removedSubscriptionIds: [],
    });
  });

  it('saves neither record when the initial payment is invalid', async () => {
    const { repository, stored } = setup();
    await expect(
      repository.createWithPayment(buildSubscriptionInput(), {
        status: 'paid',
        paidOn: '2026-04-02', // tomorrow
        amount: 64900,
      }),
    ).rejects.toBeInstanceOf(PaymentRejectedError);
    await expect(
      repository.createWithPayment(buildSubscriptionInput(), {
        status: 'paid',
        paidOn: '2026-03-08',
        amount: -5,
      }),
    ).rejects.toBeInstanceOf(PaymentValidationError);
    expect(stored()).toBeUndefined();
  });

  it('records renewals with name and category snapshots', async () => {
    const { repository } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: envelope([buildSubscription()]) });
    const renewal = await repository.recordPayment(
      'sub-1',
      buildPaymentDraft({ dueDate: '2026-02-07', paidOn: '2026-02-07', note: 'Card' }),
    );
    expect(renewal).toMatchObject({
      subscriptionId: 'sub-1',
      dueDate: '2026-02-07',
      subscriptionName: 'Netflix',
      category: 'entertainment',
      note: 'Card',
    });
    expect((await repository.load()).payments).toEqual([renewal]);
  });

  it('rejects payments for unknown subscriptions or off-schedule dates without writing', async () => {
    const raw = envelope([buildSubscription()]);
    const { repository, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });

    await expect(repository.recordPayment('missing', buildPaymentDraft())).rejects.toBeInstanceOf(
      SubscriptionNotFoundError,
    );
    await expect(
      repository.recordPayment('sub-1', buildPaymentDraft({ dueDate: '2026-02-08' })),
    ).rejects.toMatchObject({ reason: 'not-a-billing-date' });
    expect(storage.snapshot()[SUBSCRIPTIONS_STORAGE_KEY]).toBe(raw);
  });

  it('rejects a second successful payment for the same occurrence', async () => {
    const { repository } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: envelope([buildSubscription()]) });
    await repository.recordPayment('sub-1', buildPaymentDraft());
    await expect(repository.recordPayment('sub-1', buildPaymentDraft())).rejects.toMatchObject({
      reason: 'duplicate',
    });
    expect((await repository.load()).payments).toHaveLength(1);
  });

  it('accepts only one of two concurrent successful payments for an occurrence', async () => {
    const { repository } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: envelope([buildSubscription()]) });
    const results = await Promise.allSettled([
      repository.recordPayment('sub-1', buildPaymentDraft()),
      repository.recordPayment('sub-1', buildPaymentDraft({ paidOn: '2026-01-08' })),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect((await repository.load()).payments).toHaveLength(1);
  });

  it('allows failed attempts before a success for the same occurrence', async () => {
    const { repository } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: envelope([buildSubscription()]) });
    const attempt = { status: 'failed', attemptedOn: '2026-01-07' } as const;
    await repository.recordPayment('sub-1', buildPaymentDraft(attempt));
    await repository.recordPayment(
      'sub-1',
      buildPaymentDraft({ ...attempt, attemptedOn: '2026-01-08' }),
    );
    await repository.recordPayment('sub-1', buildPaymentDraft({ paidOn: '2026-01-09' }));
    const statuses = (await repository.load()).payments.map((p) => p.status);
    expect(statuses).toEqual(['failed', 'failed', 'paid']);
  });

  it('keeps payment history when the subscription is cancelled or repriced', async () => {
    const { repository } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: envelope([buildSubscription()]) });
    const payment = await repository.recordPayment('sub-1', buildPaymentDraft());

    await repository.update('sub-1', {
      amount: 79900,
      name: 'Netflix Premium',
      category: 'other',
      status: 'cancelled',
    });
    const { payments } = await repository.load();
    expect(payments).toEqual([payment]);
    expect(payments[0]).toMatchObject({ amount: 64900, subscriptionName: 'Netflix' });
  });

  it("deletes a subscription together with all of its payments, leaving others' alone", async () => {
    const other = buildSubscription({ id: 'sub-2', name: 'Spotify' });
    const { repository, stored } = setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([buildSubscription(), other]),
    });
    await repository.recordPayment('sub-1', buildPaymentDraft());
    await repository.recordPayment(
      'sub-1',
      buildPaymentDraft({ dueDate: '2026-02-07', status: 'failed', attemptedOn: '2026-02-07' }),
    );
    const kept = await repository.recordPayment('sub-2', buildPaymentDraft());

    await repository.remove('sub-1');

    expect(stored()).toEqual({
      version: 4,
      subscriptions: [other],
      payments: [kept],
      removedSubscriptionIds: [],
    });
  });

  it('deletes nothing when the write fails: subscription and payments stay together', async () => {
    const memory = createMemoryKeyValueStorage({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([buildSubscription()], SUBSCRIPTIONS_DATA_VERSION, [
        buildPaidPayment({ id: 'p1' }),
      ]),
    });
    const before = memory.snapshot();
    const failingWrites = {
      getItem: memory.getItem,
      removeItem: memory.removeItem,
      setItem: () => Promise.reject(new Error('Disk full')),
    };
    const repository = createSubscriptionRepository(failingWrites, { now: () => NOW });

    await expect(repository.remove('sub-1')).rejects.toThrow('Disk full');
    expect(memory.snapshot()).toEqual(before);
    const { subscriptions, payments } = await repository.load();
    expect(subscriptions.map((s) => s.id)).toEqual(['sub-1']);
    expect(payments.map((p) => p.id)).toEqual(['p1']);
  });

  it('keeps the tracking start when the subscription is edited', async () => {
    const { repository } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: envelope([buildSubscription()]) });
    const updated = await repository.update('sub-1', { anchorDate: '2026-02-15' });
    expect(updated.paymentsTrackedFrom).toBe('2026-01-07');
  });

  it('removes a payment to correct a mistake', async () => {
    const { repository } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: envelope([buildSubscription()]) });
    const payment = await repository.recordPayment('sub-1', buildPaymentDraft());
    await repository.removePayment(payment.id);
    expect((await repository.load()).payments).toEqual([]);
    await expect(repository.removePayment(payment.id)).rejects.toBeInstanceOf(PaymentNotFoundError);
    // The occurrence can be recorded again.
    await expect(repository.recordPayment('sub-1', buildPaymentDraft())).resolves.toBeDefined();
  });

  it('skips invalid and duplicate successful payments on load and backs up the original', async () => {
    const good = buildPaidPayment({ id: 'p1' });
    const raw = envelope([buildSubscription()], SUBSCRIPTIONS_DATA_VERSION, [
      good,
      buildPaidPayment({ id: 'p2' }),
      { ...buildFailedPayment({ id: 'p3' }), amount: -1 },
    ]);
    const { repository, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });

    const { payments, issues } = await repository.load();
    expect(payments).toEqual([good]);
    expect(issues).toEqual([{ kind: 'invalid-records', count: 2 }]);
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBe(raw);
  });

  it('hides payments without a loaded subscription but never deletes them', async () => {
    const orphan = buildPaidPayment({ id: 'orphan', subscriptionId: 'deleted' });
    const own = buildPaidPayment({ id: 'own' });
    const { repository, stored } = setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([buildSubscription()], SUBSCRIPTIONS_DATA_VERSION, [
        orphan,
        own,
      ]),
    });

    expect(await repository.load()).toEqual({
      subscriptions: [buildSubscription()],
      payments: [own],
      issues: [],
    });
    await repository.update('sub-1', { notes: 'x' });
    expect(stored().payments).toEqual([orphan, own]);
  });

  it('never deletes the payments of a subscription record that failed validation', async () => {
    const good = buildSubscription({ id: 'sub-1' });
    const unreadable = { ...buildSubscription({ id: 'sub-2' }), amount: 'lots' };
    const goodPayment = buildPaidPayment({ id: 'p1', subscriptionId: 'sub-1' });
    const history = [
      buildPaidPayment({ id: 'p2', subscriptionId: 'sub-2' }),
      buildFailedPayment({ id: 'p3', subscriptionId: 'sub-2' }),
    ];
    const raw = envelope([good, unreadable], SUBSCRIPTIONS_DATA_VERSION, [goodPayment, ...history]);
    const { repository, storage, stored } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });

    // Partial load: the unreadable subscription and its payments are hidden and reported.
    expect(await repository.load()).toEqual({
      subscriptions: [good],
      payments: [goodPayment],
      issues: [{ kind: 'invalid-records', count: 1 }],
    });
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBe(raw);

    // Writes — even after the unreadable record itself is gone and the list looks complete —
    // keep that history in storage.
    await repository.update('sub-1', { notes: 'first write' });
    await repository.update('sub-1', { notes: 'second write' });
    await repository.recordPayment('sub-1', buildPaymentDraft({ dueDate: '2026-02-07' }));
    expect(stored().payments).toEqual(expect.arrayContaining(history));

    // Deleting the readable subscription removes only its own payments.
    await repository.remove('sub-1');
    expect(stored().payments).toEqual(history);
  });

  it('writes nothing when storage cannot be read', async () => {
    const raw = envelope([buildSubscription()], SUBSCRIPTIONS_DATA_VERSION, [buildPaidPayment()]);
    const memory = createMemoryKeyValueStorage({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });
    const setItem = jest.fn(memory.setItem);
    const unreadable = {
      getItem: () => Promise.reject(new Error('I/O error')),
      setItem,
      removeItem: memory.removeItem,
    };
    const repository = createSubscriptionRepository(unreadable, { now: () => NOW });

    await expect(repository.load()).rejects.toThrow('I/O error');
    await expect(repository.update('sub-1', { notes: 'x' })).rejects.toThrow('I/O error');
    await expect(repository.remove('sub-1')).rejects.toThrow('I/O error');
    expect(setItem).not.toHaveBeenCalled();
    expect(memory.snapshot()[SUBSCRIPTIONS_STORAGE_KEY]).toBe(raw);
  });

  it('backs up payment history from an unreadable envelope before any write replaces it', async () => {
    const raw = JSON.stringify({
      version: 3,
      subscriptions: [buildSubscription()],
      payments: { not: 'a list' },
    });
    const { repository, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });

    expect((await repository.load()).issues).toEqual([{ kind: 'corrupted' }]);
    await repository.create(buildSubscriptionInput({ name: 'New' }));
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBe(raw);
  });

  it('never gives a new subscription the id of hidden payments', async () => {
    const orphan = buildPaidPayment({ id: 'orphan', subscriptionId: 'taken' });
    const storage = createMemoryKeyValueStorage({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([], SUBSCRIPTIONS_DATA_VERSION, [orphan]),
    });
    const ids = ['taken', 'fresh'];
    const repository = createSubscriptionRepository(storage, {
      now: () => NOW,
      generateId: () => ids.shift() ?? 'later',
    });

    const created = await repository.create(buildSubscriptionInput());
    expect(created.id).toBe('fresh');
    expect((await repository.load()).payments).toEqual([]);
  });
});

describe('subscription repository — remove from the list', () => {
  const cancelled = buildSubscription({
    id: 'sub-1',
    name: 'Netflix',
    category: 'entertainment',
    status: 'cancelled',
  });
  const other = buildSubscription({ id: 'sub-2', name: 'Spotify', category: 'music' });
  const paid = buildPaidPayment({
    id: 'p1',
    subscriptionId: 'sub-1',
    subscriptionName: 'Netflix (old plan)',
    category: 'entertainment',
    amount: 49900,
    currency: 'USD',
    dueDate: '2026-01-07',
    paidOn: '2026-01-08',
  });
  const failed = buildFailedPayment({
    id: 'p2',
    subscriptionId: 'sub-1',
    dueDate: '2026-02-07',
    attemptedOn: '2026-02-07',
  });
  const otherPaid = buildPaidPayment({ id: 'p3', subscriptionId: 'sub-2' });
  const seeded = () =>
    setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([cancelled, other], SUBSCRIPTIONS_DATA_VERSION, [
        paid,
        failed,
        otherPaid,
      ]),
    });

  it('removes a cancelled subscription and keeps every payment, unchanged, as history', async () => {
    const { repository, stored } = seeded();
    await repository.removeFromList('sub-1');

    expect(stored()).toEqual({
      version: 4,
      subscriptions: [other],
      payments: [paid, failed, otherPaid],
      removedSubscriptionIds: ['sub-1'],
    });
    expect(await repository.load()).toEqual({
      subscriptions: [other],
      payments: [paid, failed, otherPaid],
      issues: [],
    });
    expect(await repository.getById('sub-1')).toBeUndefined();
  });

  it('refuses an active subscription, and unknown ids, without writing', async () => {
    const { repository, storage } = seeded();
    const before = storage.snapshot();
    await expect(repository.removeFromList('sub-2')).rejects.toBeInstanceOf(
      SubscriptionNotCancelledError,
    );
    await expect(repository.removeFromList('missing')).rejects.toBeInstanceOf(
      SubscriptionNotFoundError,
    );
    expect(storage.snapshot()).toEqual(before);
  });

  it('changes nothing when the write fails', async () => {
    const { storage } = seeded();
    const before = storage.snapshot();
    const repository = createSubscriptionRepository(
      { ...storage, setItem: () => Promise.reject(new Error('Disk full')) },
      { now: () => NOW },
    );
    await expect(repository.removeFromList('sub-1')).rejects.toThrow('Disk full');
    expect(storage.snapshot()).toEqual(before);
    expect((await repository.load()).subscriptions.map((s) => s.id)).toEqual(['sub-1', 'sub-2']);
  });

  it('keeps no reference for a subscription without payments', async () => {
    const { repository, stored } = setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([cancelled, other]),
    });
    await repository.removeFromList('sub-1');
    expect(stored()).toEqual({
      version: 4,
      subscriptions: [other],
      payments: [],
      removedSubscriptionIds: [],
    });
  });

  it('drops the reference once the last of its payments is gone', async () => {
    const { repository, stored } = seeded();
    await repository.removeFromList('sub-1');
    await repository.removePayment('p1');
    expect(stored().removedSubscriptionIds).toEqual(['sub-1']);
    await repository.removePayment('p2');
    expect(stored().removedSubscriptionIds).toEqual([]);
  });

  it('keeps the history through later writes, and never reuses the id', async () => {
    const storage = createMemoryKeyValueStorage({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope([cancelled], SUBSCRIPTIONS_DATA_VERSION, [paid]),
    });
    const ids = ['sub-1', 'fresh'];
    const repository = createSubscriptionRepository(storage, {
      now: () => NOW,
      generateId: () => ids.shift() ?? 'later',
    });
    await repository.removeFromList('sub-1');

    const created = await repository.create(buildSubscriptionInput());
    expect(created.id).toBe('fresh');
    await repository.update('fresh', { notes: 'x' });
    expect((await repository.load()).payments).toEqual([paid]);
    await expect(
      repository.recordPayment('sub-1', buildPaymentDraft({ dueDate: '2026-02-07' })),
    ).rejects.toBeInstanceOf(SubscriptionNotFoundError);
  });

  it('shows removed subscriptions’ payments but still hides other payments without one', async () => {
    const orphan = buildPaidPayment({ id: 'o', subscriptionId: 'deleted-long-ago' });
    const { repository } = setup({
      [SUBSCRIPTIONS_STORAGE_KEY]: envelope(
        [other],
        SUBSCRIPTIONS_DATA_VERSION,
        [paid, orphan, otherPaid],
        ['sub-1'],
      ),
    });
    expect((await repository.load()).payments).toEqual([paid, otherPaid]);
    const snapshot = await repository.exportSnapshot();
    expect(snapshot.payments).toEqual([paid, otherPaid]);
    expect(snapshot.removedSubscriptionIds).toEqual(['sub-1']);
    expect(snapshot.exclusions.hiddenPayments).toBe(1);
  });

  it('skips invalid removed-subscription references on load and backs up the original', async () => {
    // A number, an empty id, a repeat, and the id of a loaded subscription.
    const raw = envelope(
      [other],
      SUBSCRIPTIONS_DATA_VERSION,
      [paid],
      [42, '', 'sub-1', 'sub-1', 'sub-2'],
    );
    const { repository, storage } = setup({ [SUBSCRIPTIONS_STORAGE_KEY]: raw });

    expect(await repository.load()).toEqual({
      subscriptions: [other],
      payments: [paid],
      issues: [{ kind: 'invalid-records', count: 4 }],
    });
    expect(storage.snapshot()[SUBSCRIPTIONS_BACKUP_KEY]).toBe(raw);
  });

  it('imports a dataset with removed subscriptions, and rejects invalid references', async () => {
    const { repository, stored } = setup();
    await repository.replaceAll({
      subscriptions: [other],
      payments: [paid, otherPaid],
      removedSubscriptionIds: ['sub-1', 'no-payments'],
    });
    expect(stored().removedSubscriptionIds).toEqual(['sub-1']);
    expect((await repository.load()).payments).toEqual([paid, otherPaid]);

    for (const removedSubscriptionIds of [['sub-2'], ['sub-1', 'sub-1'], [''], []]) {
      await expect(
        repository.replaceAll({ subscriptions: [other], payments: [paid], removedSubscriptionIds }),
      ).rejects.toBeInstanceOf(ImportValidationError);
    }
  });
});
