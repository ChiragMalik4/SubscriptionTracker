import { type ReminderRequest } from './reminderRequests';
import { type ReminderScheduler, type ScheduledReminder } from './reminderScheduler';
import { createReminderSync, reconcileReminders } from './syncReminders';

/** In-memory scheduler; ids are native-style and never derived from the request. */
function createFakeScheduler(initial: ScheduledReminder[] = []) {
  let nextId = 100;
  const scheduled = [...initial];
  const scheduler: ReminderScheduler & { scheduled: ScheduledReminder[] } = {
    scheduled,
    list: jest.fn(async () => scheduled.map((r) => ({ ...r }))),
    schedule: jest.fn(async (request: ReminderRequest) => {
      const id = `native-${nextId++}`;
      scheduled.push({ id, subscriptionId: request.subscriptionId, signature: request.signature });
      return id;
    }),
    cancel: jest.fn(async (id: string) => {
      const index = scheduled.findIndex((r) => r.id === id);
      if (index >= 0) scheduled.splice(index, 1);
    }),
  };
  return scheduler;
}

const request = (subscriptionId: string, signature = `${subscriptionId}-v1`): ReminderRequest => ({
  subscriptionId,
  signature,
  fireOn: '2026-01-06',
  minutesOfDay: 540,
  title: `${subscriptionId} renews tomorrow`,
  body: 'Payment due 7 Jan 2026.',
});
const stored = (id: string, subscriptionId: string, signature = `${subscriptionId}-v1`) => ({
  id,
  subscriptionId,
  signature,
});
const signatures = (scheduler: { scheduled: ScheduledReminder[] }) =>
  scheduler.scheduled.map((r) => r.signature).sort();

describe('reconcileReminders', () => {
  it('schedules what is missing and is a no-op when run again', async () => {
    const scheduler = createFakeScheduler();
    expect(await reconcileReminders(scheduler, [request('a'), request('b')])).toEqual({
      scheduled: 2,
      cancelled: 0,
      kept: 0,
    });
    expect(await reconcileReminders(scheduler, [request('a'), request('b')])).toEqual({
      scheduled: 0,
      cancelled: 0,
      kept: 2,
    });
    expect(signatures(scheduler)).toEqual(['a-v1', 'b-v1']);
  });

  it('replaces stale reminders (date or text changed) using the native ids', async () => {
    const scheduler = createFakeScheduler([stored('x1', 'a', 'a-old')]);
    await reconcileReminders(scheduler, [request('a', 'a-new')]);
    expect(scheduler.cancel).toHaveBeenCalledWith('x1');
    expect(signatures(scheduler)).toEqual(['a-new']);
  });

  it('cancels reminders of subscriptions that are no longer planned (cancelled or deleted)', async () => {
    const scheduler = createFakeScheduler([stored('x1', 'a'), stored('x2', 'gone')]);
    expect(await reconcileReminders(scheduler, [request('a')])).toEqual({
      scheduled: 0,
      cancelled: 1,
      kept: 1,
    });
    expect(scheduler.cancel).toHaveBeenCalledWith('x2');
  });

  it('removes duplicates of the same reminder, keeping one', async () => {
    const scheduler = createFakeScheduler([
      stored('x1', 'a'),
      stored('x2', 'a'),
      stored('x3', 'a'),
    ]);
    await reconcileReminders(scheduler, [request('a')]);
    expect(scheduler.scheduled.map((r) => r.id)).toEqual(['x1']);
  });

  it('clears everything for an empty plan', async () => {
    const scheduler = createFakeScheduler([stored('x1', 'a'), stored('x2', 'b')]);
    await reconcileReminders(scheduler, []);
    expect(scheduler.scheduled).toEqual([]);
  });

  it('keeps going when one operation fails, then reports the error', async () => {
    const scheduler = createFakeScheduler([stored('x1', 'gone')]);
    jest.mocked(scheduler.schedule).mockRejectedValueOnce(new Error('alarm limit'));
    await expect(reconcileReminders(scheduler, [request('a'), request('b')])).rejects.toThrow(
      'alarm limit',
    );
    expect(signatures(scheduler)).toEqual(['b-v1']);
    // The next run repairs what failed.
    await reconcileReminders(scheduler, [request('a'), request('b')]);
    expect(signatures(scheduler)).toEqual(['a-v1', 'b-v1']);
  });

  it('fails without changes when the schedule cannot be read', async () => {
    const scheduler = createFakeScheduler([stored('x1', 'gone')]);
    jest.mocked(scheduler.list).mockRejectedValueOnce(new Error('native error'));
    await expect(reconcileReminders(scheduler, [request('a')])).rejects.toThrow('native error');
    expect(scheduler.cancel).not.toHaveBeenCalled();
    expect(scheduler.schedule).not.toHaveBeenCalled();
  });
});

describe('createReminderSync', () => {
  it('runs one reconciliation at a time and collapses queued plans into the latest', async () => {
    const scheduler = createFakeScheduler();
    const sync = createReminderSync(scheduler);

    const first = sync.sync([request('a')]);
    const second = sync.sync([request('a'), request('b')]);
    const third = sync.sync([request('c')]);
    await Promise.all([first, second, third]);

    // The first plan ran; the two queued meanwhile collapsed into one run of the latest.
    expect(scheduler.list).toHaveBeenCalledTimes(2);
    expect(signatures(scheduler)).toEqual(['c-v1']);
  });

  it('never schedules duplicates under concurrent syncs', async () => {
    const scheduler = createFakeScheduler();
    const sync = createReminderSync(scheduler);
    await Promise.all(Array.from({ length: 5 }, () => sync.sync([request('a')])));
    expect(scheduler.schedule).toHaveBeenCalledTimes(1);
    expect(scheduler.scheduled).toHaveLength(1);
  });

  it('recovers after a failed run', async () => {
    const scheduler = createFakeScheduler();
    jest.mocked(scheduler.list).mockRejectedValueOnce(new Error('native error'));
    const sync = createReminderSync(scheduler);
    await expect(sync.sync([request('a')])).rejects.toThrow('native error');
    await sync.sync([request('a')]);
    expect(signatures(scheduler)).toEqual(['a-v1']);
  });
});
