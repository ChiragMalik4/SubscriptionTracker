import {
  displayDate,
  displayPeriod,
  excludedNote,
  money,
  moneyIn,
  monthLabel,
  monthTitle,
  originalMoney,
  ratesNote,
  relativeDays,
  symbolIn,
  timeOfDay,
  totalText,
} from './format';

describe('format', () => {
  it('formats money in INR with Indian digit grouping', () => {
    expect(money(149900, 'INR')).toBe('₹1,499.00');
    expect(money(10000000, 'INR')).toBe('₹1,00,000.00');
  });

  it('formats an amount in each currency’s own locale', () => {
    expect(money(10000000, 'USD')).toBe('$100,000.00');
    expect(money(149900, 'GBP')).toBe('£1,499.00');
  });

  it('formats dates and month labels in the app locale', () => {
    expect(displayDate('2026-04-07')).toBe('7 Apr 2026');
    expect(monthLabel('2026-04-30')).toBe('Apr');
    expect(monthLabel('2026-04-30', 'narrow')).toBe('A');
    expect(monthTitle('2026-04-30')).toBe('April 2026');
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

  it('tells currencies that share a symbol apart when showing original amounts', () => {
    expect(originalMoney(1299, 'USD')).toBe('US$12.99');
    expect(originalMoney(500, 'AUD')).toBe('A$5.00');
    expect(originalMoney(500, 'CAD')).toBe('CA$5.00');
    expect(originalMoney(500, 'SGD')).toBe('SGD 5.00');
    expect(originalMoney(10000000, 'INR')).toBe('₹1,00,000.00');
    expect(originalMoney(500, 'EUR')).toBe('€5.00');
    expect(moneyIn(1299, 'USD', 'USD')).toBe('$12.99');
    expect(moneyIn(1299, 'USD', 'INR')).toBe('US$12.99');
    expect(symbolIn('USD', 'USD')).toBe('$');
    expect(symbolIn('USD', 'AUD')).toBe('US$');
    expect(symbolIn('EUR', 'INR')).toBe('€');
  });

  it('shows converted totals, never an unconverted amount with the display symbol', () => {
    expect(totalText({ amount: 149900, unconverted: {}, complete: true }, 'INR')).toBe('₹1,499.00');
    expect(totalText({ amount: 0, unconverted: {}, complete: true }, 'INR')).toBe('₹0.00');
    expect(totalText({ amount: 5000, unconverted: { USD: 1299 }, complete: false }, 'INR')).toBe(
      '₹50.00',
    );
    expect(totalText({ amount: 0, unconverted: { USD: 1299 }, complete: false }, 'INR')).toBe('—');
  });

  it('lists the amounts left out of a total', () => {
    expect(excludedNote({ amount: 5, unconverted: {}, complete: true })).toBeNull();
    expect(excludedNote({ amount: 5, unconverted: { USD: 1299 }, complete: false })).toBe(
      'Excludes US$12.99 — no exchange rate yet',
    );
    expect(
      excludedNote({ amount: 0, unconverted: { EUR: 500, USD: 1299, AED: 100 }, complete: false }),
    ).toBe('Excludes US$12.99, €5.00 and AED 1.00 — no exchange rate yet');
  });

  it('describes the exchange rates behind converted amounts', () => {
    const rates = { observedOn: '2026-12-05' };
    const base = { rates, stale: false, failure: null, refreshing: false };
    expect(ratesNote(base)).toBe('Converted at rates from 5 Dec 2026');
    expect(ratesNote({ ...base, stale: true, failure: { kind: 'network' } })).toBe(
      'Converted at rates from 5 Dec 2026 · out of date · offline',
    );
    expect(ratesNote({ ...base, failure: { kind: 'http' } })).toBe(
      'Converted at rates from 5 Dec 2026 · couldn’t update',
    );
    expect(ratesNote({ ...base, rates: null, refreshing: true })).toBe('Getting exchange rates…');
    expect(ratesNote({ ...base, rates: null, failure: { kind: 'timeout' } })).toBe(
      'No exchange rates yet · offline',
    );
    expect(ratesNote({ ...base, rates: null })).toBe('No exchange rates yet');
  });
});
