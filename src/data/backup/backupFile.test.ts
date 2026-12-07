import { type AppSettings } from '@/domain/settings/settings';
import { buildFailedPayment, buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { MAX_BACKUP_BYTES, parseBackup, serializeBackup } from './backupFile';

const TODAY = '2026-04-01';
const settings: AppSettings = { currency: 'USD', theme: 'dark', reminderDaysBefore: 3 };
const netflix = buildSubscription({ id: 'n', name: 'Netflix', notes: 'Family plan' });
const spotify = buildSubscription({ id: 's', name: 'Spotify', status: 'cancelled' });
const paid = buildPaidPayment({ id: 'p1', subscriptionId: 'n', dueDate: '2026-01-07' });
const failed = buildFailedPayment({ id: 'p2', subscriptionId: 'n', dueDate: '2026-02-07' });
const contents = { settings, subscriptions: [netflix, spotify], payments: [paid, failed] };
const EXPORTED_AT = new Date('2026-03-31T12:00:00.000Z');

const fileWith = (changes: Record<string, unknown>) =>
  JSON.stringify({ ...JSON.parse(serializeBackup(contents, EXPORTED_AT)), ...changes });
const errorOf = (text: string) => {
  const result = parseBackup(text, { today: TODAY });
  return result.ok ? null : result.error;
};

describe('backup file', () => {
  it('round-trips settings, subscriptions and payment history exactly', () => {
    const text = serializeBackup(contents, EXPORTED_AT);
    expect(parseBackup(text, { today: TODAY })).toEqual({
      ok: true,
      backup: { ...contents, exportedAt: EXPORTED_AT.toISOString() },
    });
  });

  it('records the format, its version and the versions of what it contains', () => {
    expect(JSON.parse(serializeBackup(contents, EXPORTED_AT))).toMatchObject({
      format: 'subtrack-backup',
      formatVersion: 1,
      exportedAt: '2026-03-31T12:00:00.000Z',
      settings: { version: 1, settings },
      data: { version: 2 },
    });
  });

  it('round-trips an empty backup', () => {
    const empty = { settings, subscriptions: [], payments: [] };
    const result = parseBackup(serializeBackup(empty, EXPORTED_AT), { today: TODAY });
    expect(result.ok && result.backup.subscriptions).toEqual([]);
  });

  it('upgrades data saved in an older version with the app’s migrations', () => {
    const { paymentsTrackedFrom: _, ...v1 } = netflix;
    const result = parseBackup(fileWith({ data: { version: 1, subscriptions: [v1] } }), {
      today: TODAY,
    });
    expect(result).toMatchObject({
      ok: true,
      backup: {
        subscriptions: [{ ...v1, paymentsTrackedFrom: '2026-04-07' }],
        payments: [],
      },
    });
  });

  it.each([
    ['too-large', 'x'.repeat(MAX_BACKUP_BYTES + 1)],
    ['not-json', '{"format": '],
    ['not-a-backup', JSON.stringify({ version: 2, subscriptions: [] })],
    ['not-a-backup', fileWith({ format: 'other-app' })],
    ['newer-version', fileWith({ formatVersion: 2 })],
    ['newer-version', fileWith({ settings: { version: 2, settings } })],
    ['newer-version', fileWith({ data: { version: 3, subscriptions: [], payments: [] } })],
    [
      'invalid-settings',
      fileWith({ settings: { version: 1, settings: { ...settings, currency: 'XYZ' } } }),
    ],
    ['invalid-settings', fileWith({ settings: { version: 1, settings: { currency: 'INR' } } })],
    ['invalid-data', fileWith({ data: { version: 2, subscriptions: 'no' } })],
  ])('rejects %s files', (kind, text) => {
    expect(errorOf(text)?.kind).toBe(kind);
  });

  it('rejects the whole file when any record is invalid or inconsistent', () => {
    const data = (subscriptions: unknown[], payments: unknown[]) =>
      fileWith({ data: { version: 2, subscriptions, payments } });
    expect(errorOf(data([netflix, { ...spotify, amount: 1.5 }], []))).toEqual({
      kind: 'invalid-data',
      problems: expect.objectContaining({ invalidSubscriptions: 1 }),
    });
    expect(errorOf(data([netflix], [paid, { id: 'x' }]))).toMatchObject({
      problems: { invalidPayments: 1 },
    });
    expect(errorOf(data([netflix], [{ ...paid, subscriptionId: 'gone' }]))).toMatchObject({
      problems: { orphanPayments: 1 },
    });
    expect(errorOf(data([netflix, { ...spotify, id: 'n' }], []))).toMatchObject({
      problems: { duplicateIds: 1 },
    });
    expect(errorOf(data([netflix], [paid, { ...paid, id: 'p3' }]))).toMatchObject({
      problems: { duplicatePaid: 1 },
    });
    // Failed attempts may repeat for an occurrence.
    const retry = { ...failed, id: 'p4' };
    expect(errorOf(data([netflix], [failed, retry, paid]))).toBeNull();
  });
});
