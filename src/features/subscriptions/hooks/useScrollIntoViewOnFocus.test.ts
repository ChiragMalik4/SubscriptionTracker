import { act, renderHook } from '@testing-library/react-native';
import { Keyboard, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';

import { useScrollIntoViewOnFocus } from './useScrollIntoViewOnFocus';

type KeyboardEvent = 'keyboardDidShow' | 'keyboardDidHide';

const listeners = new Map<KeyboardEvent, () => void>();
const remove = jest.fn();

beforeEach(() => {
  listeners.clear();
  remove.mockClear();
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((
    event: KeyboardEvent,
    cb: () => void,
  ) => {
    listeners.set(event, cb);
    return { remove };
  }) as unknown as typeof Keyboard.addListener);
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
});

afterEach(() => jest.restoreAllMocks());

const layout = (y: number, height = 100) =>
  ({ nativeEvent: { layout: { x: 0, y, width: 390, height } } }) as LayoutChangeEvent;

/** Renders the hook with the field at y = 40 (container) + 600 (field) in the scroll content. */
async function setup() {
  const { result, unmount } = await renderHook(() => useScrollIntoViewOnFocus({ margin: 16 }));
  const scrollTo = jest.fn();
  result.current.scrollRef.current = { scrollTo } as unknown as ScrollViewInstance;
  const { bindings, onScrollLayout } = result.current;
  bindings.onContainerLayout(layout(40));
  bindings.onTargetLayout(layout(600));
  onScrollLayout(layout(0, 700)); // initial viewport, keyboard hidden
  const emit = (event: KeyboardEvent) => act(() => listeners.get(event)?.());
  return { result, unmount, scrollTo, bindings, onScrollLayout, emit };
}

const FIELD_Y = { y: 40 + 600 - 16, animated: true };

describe('useScrollIntoViewOnFocus', () => {
  it('scrolls the field into view immediately when focused with the keyboard open', async () => {
    const { bindings, scrollTo } = await setup();
    jest.mocked(Keyboard.isVisible).mockReturnValue(true);

    bindings.onFocus();

    expect(scrollTo).toHaveBeenCalledWith(FIELD_Y);
  });

  it('waits for the keyboard, then scrolls again once the viewport has shrunk', async () => {
    const { bindings, onScrollLayout, scrollTo, emit } = await setup();

    bindings.onFocus();
    expect(scrollTo).not.toHaveBeenCalled();

    await emit('keyboardDidShow');
    expect(scrollTo).toHaveBeenCalledTimes(1);

    // Keyboard-avoiding padding lands: the viewport shrinks and the (now unclamped) scroll repeats.
    onScrollLayout(layout(0, 380));
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenLastCalledWith(FIELD_Y);

    // Later layouts don't keep re-scrolling.
    onScrollLayout(layout(0, 360));
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('ignores the keyboard when the field is not focused', async () => {
    const { onScrollLayout, scrollTo, emit } = await setup();
    await emit('keyboardDidShow');
    onScrollLayout(layout(0, 380));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('cancels the pending scroll on blur or keyboard hide', async () => {
    const { bindings, onScrollLayout, scrollTo, emit } = await setup();
    bindings.onFocus();
    await emit('keyboardDidShow');
    bindings.onBlur();
    onScrollLayout(layout(0, 380));
    expect(scrollTo).toHaveBeenCalledTimes(1);

    bindings.onFocus();
    await emit('keyboardDidShow');
    await emit('keyboardDidHide');
    onScrollLayout(layout(0, 300));
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('never scrolls above the top', async () => {
    const { bindings, scrollTo } = await setup();
    bindings.onContainerLayout(layout(0));
    bindings.onTargetLayout(layout(4));
    jest.mocked(Keyboard.isVisible).mockReturnValue(true);
    bindings.onFocus();
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
  });

  it('removes its keyboard listeners on unmount', async () => {
    const { unmount } = await setup();
    await unmount();
    expect(remove).toHaveBeenCalledTimes(2);
  });
});
