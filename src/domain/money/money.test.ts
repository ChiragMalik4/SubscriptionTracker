import { formatMoney } from './money';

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
