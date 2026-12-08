import { fireEvent, screen } from '@testing-library/react-native';

import { subscriptionStore } from '@/store/useSubscriptionStore';
import { buildPaidPayment } from '@/test/paymentFixtures';
import { renderWithProviders } from '@/test/render';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { RecordPaymentScreen } from './RecordPaymentScreen';

const mockRouter = {
  push: jest.fn(),
  back: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => true),
};

jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 100 }));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/lib/hooks/useToday', () => ({ useToday: () => '2026-03-05' }));

const initialState = subscriptionStore.getState();
// Monthly on the 7th from 7 Jan; January is paid, so 7 Feb is next (overdue) and 7 Mar upcoming.
const netflix = buildSubscription({ id: 'n', name: 'Netflix', amount: 64900 });
const januaryPaid = buildPaidPayment({ id: 'jan', subscriptionId: 'n', dueDate: '2026-01-07' });
const recordPayment = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  recordPayment.mockResolvedValue(undefined);
  subscriptionStore.setState({
    ...initialState,
    status: 'ready',
    subscriptions: [netflix],
    payments: [januaryPaid],
    recordPayment,
  });
});

describe('RecordPaymentScreen', () => {
  it('offers the next due occurrence up to the current one, defaulting to the next due', async () => {
    await renderWithProviders(<RecordPaymentScreen id="n" />);

    expect(screen.getByRole('button', { name: '7 Feb 2026', selected: true })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: '7 Mar 2026' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '7 Jan 2026' })).not.toBeOnTheScreen(); // paid
    expect(screen.getByLabelText('Amount').props.value).toBe('649');
  });

  it('records a successful payment for the chosen occurrence and goes back', async () => {
    await renderWithProviders(<RecordPaymentScreen id="n" />);
    await fireEvent.changeText(screen.getByLabelText('Note (optional)'), 'UPI');
    await fireEvent.press(screen.getByRole('button', { name: 'Save payment' }));

    expect(recordPayment).toHaveBeenCalledWith('n', {
      dueDate: '2026-02-07',
      amount: 64900,
      status: 'paid',
      paidOn: '2026-02-07',
      note: 'UPI',
    });
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('records a failed attempt with an attempt date, never a payment date', async () => {
    await renderWithProviders(<RecordPaymentScreen id="n" />);
    await fireEvent.press(screen.getByRole('button', { name: '7 Mar 2026' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Failed' }));

    expect(screen.getByText('Attempted on')).toBeOnTheScreen();
    expect(
      screen.getByText('Failed attempts are kept in the history but never count as spending.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Save payment' }));

    expect(recordPayment).toHaveBeenCalledWith('n', {
      dueDate: '2026-03-07',
      amount: 64900,
      status: 'failed',
      attemptedOn: '2026-02-07',
    });
  });

  it('validates the amount before saving', async () => {
    await renderWithProviders(<RecordPaymentScreen id="n" />);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '');
    await fireEvent.press(screen.getByRole('button', { name: 'Save payment' }));

    expect(screen.getByText('Enter an amount')).toBeOnTheScreen();
    expect(recordPayment).not.toHaveBeenCalled();
  });

  it('shows a rejected save (e.g. a duplicate) and stays on the screen', async () => {
    recordPayment.mockRejectedValue(
      new Error('A successful payment is already recorded for this billing date.'),
    );
    await renderWithProviders(<RecordPaymentScreen id="n" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save payment' }));

    expect(
      screen.getByText(
        "Couldn't save: A successful payment is already recorded for this billing date.",
      ),
    ).toBeOnTheScreen();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('has nothing to record for a cancelled subscription', async () => {
    subscriptionStore.setState({ subscriptions: [{ ...netflix, status: 'cancelled' }] });
    await renderWithProviders(<RecordPaymentScreen id="n" />);
    expect(screen.getByText('Nothing to record')).toBeOnTheScreen();
  });

  it('shows not-found and loading states', async () => {
    await renderWithProviders(<RecordPaymentScreen id="missing" />);
    expect(screen.getByText('Subscription not found')).toBeOnTheScreen();

    await renderWithProviders(<RecordPaymentScreen id={null} />);
    expect(screen.getByText('Subscription not found')).toBeOnTheScreen();
    mockRouter.canGoBack.mockReturnValueOnce(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');

    subscriptionStore.setState({ status: 'loading' });
    await renderWithProviders(<RecordPaymentScreen id="n" />);
    expect(screen.getByText('Loading…')).toBeOnTheScreen();
  });

  it('records the payment in the subscription’s own currency', async () => {
    const usd = buildSubscription({ id: 'u', name: 'Cloud', currency: 'USD', amount: 1299 });
    subscriptionStore.setState({ subscriptions: [usd], payments: [] });
    await renderWithProviders(<RecordPaymentScreen id="u" />);
    expect(screen.getByText('US$')).toBeOnTheScreen();
    expect(screen.getByLabelText('Amount').props.value).toBe('12.99');
  });
});
