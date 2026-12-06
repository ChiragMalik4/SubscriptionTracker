import { type ReminderRequest } from './reminderRequests';
import { type ReminderScheduler } from './reminderScheduler';

export type SyncResult = { scheduled: number; cancelled: number; kept: number };

const keyOf = (r: { subscriptionId: string; signature: string }) =>
  `${r.subscriptionId}\n${r.signature}`;

/**
 * Makes the OS schedule match `requests` exactly: our scheduled reminders that are not wanted
 * (stale, duplicated, or for subscriptions that were cancelled or deleted) are cancelled by native
 * id, and wanted ones that are missing are scheduled. Running it again changes nothing.
 * Notifications that aren't ours are never touched. Failed operations don't stop the others; the
 * first error is rethrown at the end.
 */
export async function reconcileReminders(
  scheduler: ReminderScheduler,
  requests: readonly ReminderRequest[],
): Promise<SyncResult> {
  const wanted = new Map(requests.map((r) => [keyOf(r), r]));
  const kept = new Set<string>();
  const stale: string[] = [];
  for (const reminder of await scheduler.list()) {
    const key = keyOf(reminder);
    if (wanted.has(key) && !kept.has(key)) kept.add(key);
    else stale.push(reminder.id);
  }

  const errors: unknown[] = [];
  const attempt = async (operation: () => Promise<unknown>) => {
    try {
      await operation();
      return true;
    } catch (error) {
      errors.push(error);
      return false;
    }
  };

  let cancelled = 0;
  for (const id of stale) if (await attempt(() => scheduler.cancel(id))) cancelled++;
  let scheduled = 0;
  for (const [key, request] of wanted) {
    if (!kept.has(key) && (await attempt(() => scheduler.schedule(request)))) scheduled++;
  }

  if (errors.length > 0) throw errors[0];
  return { scheduled, cancelled, kept: kept.size };
}

/**
 * Serialises reconciliations: one runs at a time, and requests arriving meanwhile collapse into a
 * single follow-up run with the latest plan. The returned promise settles after that plan is applied.
 */
export function createReminderSync(scheduler: ReminderScheduler) {
  let running: Promise<void> | null = null;
  let pending: readonly ReminderRequest[] | null = null;

  async function drain() {
    try {
      while (pending) {
        const requests = pending;
        pending = null;
        await reconcileReminders(scheduler, requests);
      }
    } finally {
      running = null;
    }
  }

  return {
    sync(requests: readonly ReminderRequest[]): Promise<void> {
      pending = requests;
      running ??= drain();
      return running;
    },
  };
}
