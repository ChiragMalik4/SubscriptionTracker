import { goBackOrHome, singleParam } from './navigation';

describe('singleParam', () => {
  it('returns a single non-empty value unchanged', () => {
    expect(singleParam('sub_123')).toBe('sub_123');
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['blank', '   '],
    ['repeated', ['a', 'b']],
    ['an array of one', ['a']],
  ])('rejects a %s param', (_label, value) => {
    expect(singleParam(value)).toBeNull();
  });
});

describe('goBackOrHome', () => {
  const makeRouter = (canGoBack: boolean) => ({
    canGoBack: jest.fn(() => canGoBack),
    back: jest.fn(),
    replace: jest.fn(),
  });

  it('goes back when there is history', () => {
    const router = makeRouter(true);
    goBackOrHome(router);
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('replaces with Home when there is nothing to go back to', () => {
    const router = makeRouter(false);
    goBackOrHome(router);
    expect(router.replace).toHaveBeenCalledWith('/');
    expect(router.back).not.toHaveBeenCalled();
  });
});
