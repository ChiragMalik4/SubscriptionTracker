import {
  addDays,
  addMonths,
  compareIsoDates,
  daysBetween,
  daysInMonth,
  formatIsoDate,
  formatIsoMonth,
  formatIsoMonthYear,
  isIsoDate,
  isLeapYear,
  monthBounds,
  monthSpan,
  periodsToDate,
  monthsBetween,
  toIsoDate,
  toLocalDate,
} from './isoDate';

describe('isLeapYear', () => {
  it.each([
    [2024, true],
    [2025, false],
    [1900, false],
    [2000, true],
    [2100, false],
  ])('%i → %s', (year, expected) => {
    expect(isLeapYear(year)).toBe(expected);
  });
});

describe('daysInMonth', () => {
  it('handles February in leap and common years', () => {
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
  });

  it('handles 30- and 31-day months', () => {
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });
});

describe('isIsoDate', () => {
  it.each(['2026-01-01', '2024-02-29', '2026-12-31'])('accepts %s', (value) => {
    expect(isIsoDate(value)).toBe(true);
  });

  it.each([
    '2026-02-29',
    '2026-02-30',
    '2026-13-01',
    '2026-00-10',
    '2026-04-31',
    '2026-1-5',
    '2026-01-01T00:00:00Z',
    '0999-01-01',
    '',
    20260101,
    null,
  ])('rejects %p', (value) => {
    expect(isIsoDate(value)).toBe(false);
  });
});

describe('addDays', () => {
  it('crosses month, year and leap-day boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('throws on invalid input', () => {
    expect(() => addDays('2026-02-30', 1)).toThrow(RangeError);
  });
});

describe('addMonths', () => {
  it('clamps month-end days to the target month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-03-31', 1)).toBe('2026-04-30');
    expect(addMonths('2026-01-30', 1)).toBe('2026-02-28');
  });

  it('keeps the original day when the target month is long enough', () => {
    expect(addMonths('2026-01-31', 2)).toBe('2026-03-31');
    expect(addMonths('2026-01-15', 1)).toBe('2026-02-15');
  });

  it('rolls across years in both directions', () => {
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
    expect(addMonths('2026-03-31', -13)).toBe('2025-02-28');
  });

  it('maps Feb 29 to Feb 28 in common years and back in leap years', () => {
    expect(addMonths('2024-02-29', 12)).toBe('2025-02-28');
    expect(addMonths('2024-02-29', 48)).toBe('2028-02-29');
  });
});

describe('daysBetween / monthsBetween / compareIsoDates', () => {
  it('counts calendar days, including leap days', () => {
    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2);
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1);
    expect(daysBetween('2026-01-10', '2026-01-03')).toBe(-7);
    expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365);
  });

  it('counts month boundaries regardless of day', () => {
    expect(monthsBetween('2026-01-31', '2026-02-01')).toBe(1);
    expect(monthsBetween('2025-11-15', '2026-02-10')).toBe(3);
  });

  it('orders dates', () => {
    expect(compareIsoDates('2026-01-01', '2026-01-02')).toBe(-1);
    expect(compareIsoDates('2026-01-02', '2026-01-02')).toBe(0);
    expect(compareIsoDates('2027-01-01', '2026-12-31')).toBe(1);
  });
});

describe('toIsoDate / monthBounds', () => {
  it('uses the local calendar date of a Date', () => {
    expect(toIsoDate(new Date(2026, 2, 5, 23, 59))).toBe('2026-03-05');
  });

  it('returns the first and last day of the month', () => {
    expect(monthBounds('2024-02-10')).toEqual({ start: '2024-02-01', end: '2024-02-29' });
    expect(monthBounds('2026-04-30')).toEqual({ start: '2026-04-01', end: '2026-04-30' });
  });
});

describe('toLocalDate', () => {
  it('returns local midnight of the date and round-trips with toIsoDate', () => {
    const date = toLocalDate('2024-02-29');
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([
      2024, 1, 29, 0,
    ]);
    expect(toIsoDate(date)).toBe('2024-02-29');
  });
});

describe('formatIsoDate', () => {
  it('formats for display without time-zone shifts', () => {
    expect(formatIsoDate('2026-04-07', 'en-IN')).toBe('7 Apr 2026');
    expect(formatIsoDate('2026-12-31', 'en-IN')).toBe('31 Dec 2026');
  });
});

describe('monthSpan', () => {
  it('is the whole month containing the date when months is 1', () => {
    expect(monthSpan('2026-02-14', 1)).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(monthSpan('2024-02-29', 1)).toEqual({ start: '2024-02-01', end: '2024-02-29' });
  });

  it('spans whole calendar months ending with the month containing the date', () => {
    expect(monthSpan('2026-03-31', 3)).toEqual({ start: '2026-01-01', end: '2026-03-31' });
    expect(monthSpan('2026-02-10', 12)).toEqual({ start: '2025-03-01', end: '2026-02-28' });
  });

  it('crosses year boundaries', () => {
    expect(monthSpan('2026-01-15', 3)).toEqual({ start: '2025-11-01', end: '2026-01-31' });
  });

  it('rejects a non-positive or fractional month count', () => {
    expect(() => monthSpan('2026-01-15', 0)).toThrow(RangeError);
    expect(() => monthSpan('2026-01-15', 1.5)).toThrow(RangeError);
  });
});

describe('formatIsoMonth', () => {
  it('formats the month name in the given locale without shifting across time zones', () => {
    expect(formatIsoMonth('2026-01-01', 'en-IN')).toBe('Jan');
    expect(formatIsoMonth('2026-12-31', 'en-IN')).toBe('Dec');
    expect(formatIsoMonth('2026-03-15', 'en-IN', 'narrow')).toBe('M');
  });
});

describe('formatIsoMonthYear', () => {
  it('formats the full month name and year for any day of the month, in UTC', () => {
    expect(formatIsoMonthYear('2026-01-01', 'en-IN')).toBe('January 2026');
    expect(formatIsoMonthYear('2026-12-31', 'en-IN')).toBe('December 2026');
    expect(formatIsoMonthYear('2024-02-29', 'en-IN')).toBe('February 2024');
  });
});

describe('periodsToDate', () => {
  it('runs from the 1st of the first month to today, against the same span one period earlier', () => {
    expect(periodsToDate('2026-03-05', 1)).toEqual({
      current: { start: '2026-03-01', end: '2026-03-05' },
      previous: { start: '2026-02-01', end: '2026-02-05' },
    });
    expect(periodsToDate('2026-03-05', 3)).toEqual({
      current: { start: '2026-01-01', end: '2026-03-05' },
      previous: { start: '2025-10-01', end: '2025-12-05' },
    });
  });

  it('clamps the comparison end to shorter months', () => {
    expect(periodsToDate('2026-03-31', 1).previous).toEqual({
      start: '2026-02-01',
      end: '2026-02-28',
    });
    expect(periodsToDate('2024-02-29', 12).previous).toEqual({
      start: '2022-03-01',
      end: '2023-02-28',
    });
  });
});
