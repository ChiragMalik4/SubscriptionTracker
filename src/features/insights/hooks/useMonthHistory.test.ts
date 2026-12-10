import { renderHook } from '@testing-library/react-native';

import { subscriptionStore } from '@/store/useSubscriptionStore';
import { buildPaidPayment } from '@/test/paymentFixtures';

import { useMonthHistory } from './useMonthHistory';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockUseToday = jest.fn(() => '2026-03-05');
jest.mock('@/lib/hooks/useToday', () => ({ useToday: () => mockUseToday() }));

const initialState = subscriptionStore.getState();

beforeEach(() => {
  mockUseToday.mockClear();
  subscriptionStore.setState({
    ...initialState,
    status: 'ready',
    payments: [buildPaidPayment({ paidOn: '2026-02-04' })],
  });
});

afterAll(() => subscriptionStore.setState(initialState));

describe('useMonthHistory', () => {
  it('returns the date it built the month for, reading the clock once per render', async () => {
    const { result } = await renderHook(() => useMonthHistory(null));
    expect(result.current.today).toBe('2026-03-05');
    expect(result.current.history.month).toBe('2026-03-01');
    expect(mockUseToday).toHaveBeenCalledTimes(1);
  });

  it('builds a chosen month with that same date', async () => {
    const { result } = await renderHook(() => useMonthHistory('2026-02-01'));
    expect(result.current.history).toMatchObject({ month: '2026-02-01', isCurrent: false });
    expect(result.current.history.paid).toHaveLength(1);
    expect(result.current.today).toBe('2026-03-05');
  });
});
