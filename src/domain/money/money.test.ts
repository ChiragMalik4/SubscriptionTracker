import { formatMoney, formatMoneyInput, parseMoneyInput } from './money';

describe('formatMoney', () => {
  it('formats paise as rupees', () => {
    expect(formatMoney(149900, 'INR', 'en-IN')).toBe('₹1,499.00');
  });

  it('uses Indian digit grouping (lakhs)', () => {
    expect(formatMoney(10000000, 'INR', 'en-IN')).toBe('₹1,00,000.00');
  });

  it('formats zero and sub-rupee amounts', () => {
    expect(formatMoney(0, 'INR', 'en-IN')).toBe('₹0.00');
    expect(formatMoney(5, 'INR', 'en-IN')).toBe('₹0.05');
  });

  it('rejects non-integer amounts', () => {
    expect(() => formatMoney(14.99, 'INR', 'en-IN')).toThrow(RangeError);
    expect(() => formatMoney(Number.NaN, 'INR', 'en-IN')).toThrow(RangeError);
  });
});

describe('parseMoneyInput', () => {
  it.each([
    ['649', 64900],
    ['649.5', 64950],
    ['649.50', 64950],
    ['0.05', 5],
    ['1,499', 149900],
    ['1,00,000.99', 10000099],
    ['₹ 129', 12900],
    [' 12 ', 1200],
    ['12.', 1200],
    ['0', 0],
  ])('%p → %i paise', (text, expected) => {
    expect(parseMoneyInput(text)).toBe(expected);
  });

  it.each(['', 'abc', '12.345', '-5', '1e3', '.5', '12..3', '1234567890', '12.3.4'])(
    'rejects %p',
    (text) => {
      expect(parseMoneyInput(text)).toBeNull();
    },
  );

  it('avoids floating-point error', () => {
    // 0.29 * 100 === 28.999999999999996 in floating point
    expect(parseMoneyInput('0.29')).toBe(29);
    expect(parseMoneyInput('1.10')).toBe(110);
  });
});

describe('formatMoneyInput', () => {
  it.each([
    [64900, '649'],
    [64950, '649.50'],
    [5, '0.05'],
    [0, '0'],
  ])('%i → %p', (amount, expected) => {
    expect(formatMoneyInput(amount)).toBe(expected);
  });

  it('round-trips through parseMoneyInput', () => {
    for (const amount of [1, 99, 100, 12345, 99999999]) {
      expect(parseMoneyInput(formatMoneyInput(amount))).toBe(amount);
    }
  });
});
