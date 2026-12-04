import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { useToday } from './useToday';

let onAppStateChange: ((state: AppStateStatus) => void) | undefined;
const remove = jest.fn();

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 0, 31, 23, 0) }); // 31 Jan 2026, 23:00 local
  onAppStateChange = undefined;
  remove.mockClear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _event: 'change',
    handler: (state: AppStateStatus) => void,
  ) => {
    onAppStateChange = handler;
    return { remove };
  }) as unknown as typeof AppState.addEventListener);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('useToday', () => {
  it("returns today's local date", async () => {
    const { result } = await renderHook(() => useToday());
    expect(result.current).toBe('2026-01-31');
  });

  it('rolls over at local midnight while the screen stays mounted', async () => {
    const { result } = await renderHook(() => useToday());

    await act(async () => {
      jest.advanceTimersByTime(60 * 60 * 1000 + 1000);
    });
    expect(result.current).toBe('2026-02-01');

    // The timer is re-armed for the following midnight.
    await act(async () => {
      jest.advanceTimersByTime(24 * 60 * 60 * 1000);
    });
    expect(result.current).toBe('2026-02-02');
  });

  it('re-reads the date when the app returns to the foreground', async () => {
    const { result } = await renderHook(() => useToday());

    // Suspended apps don't run timers: the clock jumps without the midnight timer firing.
    jest.setSystemTime(new Date(2026, 1, 3, 9, 0));
    await act(async () => onAppStateChange?.('background'));
    expect(result.current).toBe('2026-01-31');

    await act(async () => onAppStateChange?.('active'));
    expect(result.current).toBe('2026-02-03');
  });

  it('stops listening on unmount', async () => {
    const { unmount } = await renderHook(() => useToday());
    await unmount();
    expect(remove).toHaveBeenCalled();
  });
});
