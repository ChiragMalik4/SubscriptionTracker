/**
 * Test-only in-memory stand-in for `expo-notifications` (wired up by `__mocks__/expo-notifications.ts`,
 * so every test gets it automatically). Covers only the API the notifications layer uses, plus
 * `notificationsMock` helpers to set permissions, inspect scheduled requests and simulate taps.
 */

type Data = Record<string, unknown>;
type Content = { title?: string | null; body?: string | null; data?: Data };
type Request = { identifier: string; content: Content; trigger: unknown };
type Response = {
  notification: { date: number; request: Request };
  actionIdentifier: string;
};
type Permissions = {
  status: 'granted' | 'denied' | 'undetermined';
  granted: boolean;
  canAskAgain: boolean;
  expires: 'never';
  ios?: { status: number };
};

export enum SchedulableTriggerInputTypes {
  DATE = 'date',
}
export enum AndroidImportance {
  DEFAULT = 5,
}
export enum IosAuthorizationStatus {
  NOT_DETERMINED = 0,
  DENIED = 1,
  AUTHORIZED = 2,
  PROVISIONAL = 3,
  EPHEMERAL = 4,
}

const permission = (
  status: Permissions['status'],
  canAskAgain = true, // like Android after a first refusal; pass false for 'blocked'
): Permissions => ({ status, granted: status === 'granted', canAskAgain, expires: 'never' });

let nextId = 1;
let scheduled: Request[] = [];
/** Delivered notifications still shown in the notification tray. */
let presented: { date: number; request: Request }[] = [];
let current: Permissions = permission('granted');
let afterRequest: Permissions = permission('granted');
let lastResponse: Response | null = null;
const listeners = new Set<(response: Response) => void>();

export const setNotificationHandler = jest.fn();
export const setNotificationChannelAsync = jest.fn(async () => null);
export const getPermissionsAsync = jest.fn(async () => current);
export const requestPermissionsAsync = jest.fn(async () => {
  current = afterRequest;
  return current;
});
export const scheduleNotificationAsync = jest.fn(
  async (request: { content: Content; trigger: unknown }) => {
    const identifier = `native-${nextId++}`;
    scheduled.push({ identifier, content: request.content, trigger: request.trigger });
    return identifier;
  },
);
export const getAllScheduledNotificationsAsync = jest.fn(async () => scheduled.map((r) => r));
export const cancelScheduledNotificationAsync = jest.fn(async (identifier: string) => {
  scheduled = scheduled.filter((r) => r.identifier !== identifier);
});
export const getPresentedNotificationsAsync = jest.fn(async () => presented.map((n) => n));
export const dismissNotificationAsync = jest.fn(async (identifier: string) => {
  presented = presented.filter((n) => n.request.identifier !== identifier);
});
export const getLastNotificationResponse = jest.fn(() => lastResponse);
export const clearLastNotificationResponse = jest.fn(() => {
  lastResponse = null;
});
export const addNotificationResponseReceivedListener = jest.fn(
  (listener: (response: Response) => void) => {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  },
);

const responseTo = (data: Data): Response => ({
  notification: {
    date: 0,
    request: { identifier: `tapped-${nextId++}`, content: { data }, trigger: null },
  },
  actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
});

export const notificationsMock = {
  /** Clears scheduled requests, responses and listeners; permission back to granted. */
  reset() {
    nextId = 1;
    scheduled = [];
    presented = [];
    current = permission('granted');
    afterRequest = permission('granted');
    lastResponse = null;
    listeners.clear();
  },
  /** Current permission and, optionally, what the next request returns. */
  setPermission(
    status: Permissions['status'],
    options: { canAskAgain?: boolean; afterRequest?: Permissions['status'] } = {},
  ) {
    current = permission(status, options.canAskAgain);
    afterRequest = options.afterRequest ? permission(options.afterRequest) : current;
  },
  setIosProvisional() {
    current = { ...permission('denied'), ios: { status: IosAuthorizationStatus.PROVISIONAL } };
  },
  scheduled: () => scheduled.map((r) => r),
  /** Simulates scheduling done by someone else (another feature or an older app version). */
  addScheduled(content: Content, trigger: unknown = null) {
    const identifier = `native-${nextId++}`;
    scheduled.push({ identifier, content, trigger });
    return identifier;
  },
  presented: () => presented.map((n) => n.request),
  /** Simulates a delivered notification still shown in the tray. */
  addPresented(content: Content) {
    const identifier = `presented-${nextId++}`;
    presented.push({ date: 0, request: { identifier, content, trigger: null } });
    return identifier;
  },
  /** The app was opened by tapping a notification carrying `data`. */
  setLaunchResponse(data: Data): Response {
    lastResponse = responseTo(data);
    return lastResponse;
  },
  /** Delivers an existing response to the listeners (e.g. the launching one, again). */
  emit(response: Response) {
    for (const listener of listeners) listener(response);
  },
  /** A notification carrying `data` is tapped while the app runs. */
  tap(data: Data) {
    for (const listener of listeners) listener(responseTo(data));
  },
  listenerCount: () => listeners.size,
};
