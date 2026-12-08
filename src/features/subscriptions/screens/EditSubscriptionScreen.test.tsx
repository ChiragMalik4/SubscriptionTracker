import { fireEvent, screen } from '@testing-library/react-native';

import { subscriptionStore } from '@/store/useSubscriptionStore';
import { renderWithProviders } from '@/test/render';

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
