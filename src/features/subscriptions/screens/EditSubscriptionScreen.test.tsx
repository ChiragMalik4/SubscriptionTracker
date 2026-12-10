import { fireEvent, screen } from '@testing-library/react-native';

import { subscriptionStore } from '@/store/useSubscriptionStore';
import { renderWithProviders } from '@/test/render';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { EditSubscriptionScreen } from './EditSubscriptionScreen';

const mockRouter = {
  back: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => true),
};

jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 0 }));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));

const initialState = subscriptionStore.getState();

beforeEach(() => {
  jest.clearAllMocks();
  subscriptionStore.setState({ ...initialState, status: 'ready', subscriptions: [] });
});

describe('EditSubscriptionScreen — missing subscription', () => {
  it.each([
    ['an unknown id', 'missing'],
    ['a malformed id param', null],
  ])('shows not-found for %s', async (_label, id) => {
    await renderWithProviders(<EditSubscriptionScreen id={id} />);
    expect(screen.getByText('Subscription not found')).toBeOnTheScreen();
  });

  it('goes back, or Home when opened from a link with no history', async () => {
    await renderWithProviders(<EditSubscriptionScreen id={null} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);

    mockRouter.canGoBack.mockReturnValueOnce(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('shows loading until the store is ready', async () => {
    subscriptionStore.setState({ status: 'loading' });
    await renderWithProviders(<EditSubscriptionScreen id="n" />);
    expect(screen.getByText('Loading…')).toBeOnTheScreen();
  });
});

describe('EditSubscriptionScreen — saving', () => {
  const updateSubscription = jest.fn();
  const netflix = buildSubscription({ id: 'n', name: 'Netflix', amount: 64900 });

  beforeEach(() => {
    updateSubscription.mockReset().mockResolvedValue(netflix);
    subscriptionStore.setState({ subscriptions: [netflix], updateSubscription });
  });

  it('saves the changes and goes back', async () => {
    await renderWithProviders(<EditSubscriptionScreen id="n" />);
    await fireEvent.changeText(screen.getByDisplayValue('Netflix'), 'Netflix Premium');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    expect(updateSubscription).toHaveBeenCalledWith(
      'n',
      expect.objectContaining({ name: 'Netflix Premium', amount: 64900, status: 'active' }),
    );
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('reactivates a cancelled subscription through its status', async () => {
    subscriptionStore.setState({ subscriptions: [{ ...netflix, status: 'cancelled' }] });
    await renderWithProviders(<EditSubscriptionScreen id="n" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Active' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    expect(updateSubscription).toHaveBeenCalledWith(
      'n',
      expect.objectContaining({ status: 'active' }),
    );
  });

  it('stays on the form and explains a failed save', async () => {
    updateSubscription.mockRejectedValue(new Error('Storage is full'));
    await renderWithProviders(<EditSubscriptionScreen id="n" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    expect(screen.getByText("Couldn't save: Storage is full")).toBeOnTheScreen();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});
