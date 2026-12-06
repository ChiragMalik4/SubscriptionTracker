import { type InitialPaymentDraft } from '@/domain/payment/payment.types';
import { type SubscriptionInput } from '@/domain/subscription/subscription.types';
import { reminderPermissionStore } from '@/notifications/reminderPermission';
import { subscriptionStore } from '@/store/useSubscriptionStore';
import { notificationsMock, requestPermissionsAsync } from '@/test/expoNotificationsMock';
import { renderWithProviders } from '@/test/render';
import { buildSubscription, buildSubscriptionInput } from '@/test/subscriptionFixtures';

import { AddSubscriptionScreen } from './AddSubscriptionScreen';

type Submit = (input: SubscriptionInput, payment?: InitialPaymentDraft) => Promise<void>;
let submit: Submit | undefined;
const mockRouter = { push: jest.fn(), back: jest.fn() };

jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/hooks/useToday', () => ({ useToday: () => '2026-03-05' }));
// The form itself is covered elsewhere; capture what the screen does on submit.
jest.mock('../components/SubscriptionFormScreen', () => ({
  SubscriptionFormScreen: (props: { onSubmit: Submit }) => {
    submit = props.onSubmit;
    return null;
  },
}));

const initialState = subscriptionStore.getState();
const addSubscription = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  notificationsMock.reset();
  notificationsMock.setPermission('undetermined', { afterRequest: 'granted' });
  reminderPermissionStore.setState({ permission: 'unknown' });
  addSubscription.mockResolvedValue(buildSubscription());
  subscriptionStore.setState({ ...initialState, status: 'ready', addSubscription });
});

async function save(input: SubscriptionInput) {
  await renderWithProviders(<AddSubscriptionScreen />);
  await submit!(input);
  // Let the permission request (fired after navigation) settle.
  await new Promise<void>((resolve) => setImmediate(() => resolve()));
}

describe('AddSubscriptionScreen', () => {
  it('saves, goes back, then asks for notification permission once', async () => {
    await save(buildSubscriptionInput());
    expect(addSubscription).toHaveBeenCalled();
    expect(mockRouter.back).toHaveBeenCalled();
    expect(requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(reminderPermissionStore.getState().permission).toBe('granted');

    await save(buildSubscriptionInput({ name: 'Spotify' }));
    expect(requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('does not ask after saving a cancelled subscription', async () => {
    await save(buildSubscriptionInput({ status: 'cancelled' }));
    expect(requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('does not ask when saving fails', async () => {
    addSubscription.mockRejectedValue(new Error('Disk full'));
    await renderWithProviders(<AddSubscriptionScreen />);
    await expect(submit!(buildSubscriptionInput())).rejects.toThrow('Disk full');
    expect(requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('never re-prompts after a refusal', async () => {
    notificationsMock.setPermission('denied');
    await save(buildSubscriptionInput());
    expect(requestPermissionsAsync).not.toHaveBeenCalled();
  });
});
