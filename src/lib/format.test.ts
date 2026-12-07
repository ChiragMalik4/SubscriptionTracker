import { displayDate, displayPeriod, money, monthLabel, relativeDays, timeOfDay } from './format';

describe('format', () => {
  it('formats money in INR with Indian digit grouping', () => {
    expect(money(149900, 'INR')).toBe('₹1,499.00');
    expect(money(10000000, 'INR')).toBe('₹1,00,000.00');
  });

  it('formats the same amount in another currency without converting it', () => {
    expect(money(10000000, 'USD')).toBe('$100,000.00');
    expect(money(149900, 'GBP')).toBe('£1,499.00');
  });

  it('formats dates and month labels in the app locale', () => {
    expect(displayDate('2026-04-07')).toBe('7 Apr 2026');
    expect(monthLabel('2026-04-30')).toBe('Apr');
    expect(monthLabel('2026-04-30', 'narrow')).toBe('A');
    expect(displayPeriod('2026-03-01', '2026-03-05')).toBe('1 Mar 2026 – 5 Mar 2026');
    expect(displayPeriod('2026-03-01', '2026-03-01')).toBe('1 Mar 2026');
  });

  it('formats a time of day in the app locale', () => {
    expect(timeOfDay(9 * 60)).toBe('9:00 am');
    expect(timeOfDay(21 * 60 + 5)).toBe('9:05 pm');
  });

  it('describes day offsets', () => {
    expect(relativeDays(0)).toBe('today');
    expect(relativeDays(1)).toBe('tomorrow');
    expect(relativeDays(5)).toBe('in 5 days');
  });
});
