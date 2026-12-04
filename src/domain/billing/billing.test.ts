import {
  billingDateAt,
  billingDatesInRange,
  billingPeriodsPerYear,
  isBillingDate,
  nextBillingDate,
  previousBillingDate,
  normalizeCost,
  yearlyCost,
} from './billing';

describe('billingDateAt', () => {
  it('steps each cycle from the anchor', () => {
    expect(billingDateAt('2026-01-10', 'weekly', 2)).toBe('2026-01-24');
    expect(billingDateAt('2026-01-10', 'monthly', 2)).toBe('2026-03-10');
    expect(billingDateAt('2026-01-10', 'quarterly', 2)).toBe('2026-07-10');
    expect(billingDateAt('2026-01-10', 'yearly', 2)).toBe('2028-01-10');
  });

  it('returns the anchor for index 0', () => {
    expect(billingDateAt('2026-01-31', 'monthly', 0)).toBe('2026-01-31');
  });

  it('does not drift after a short month (month-end anchor)', () => {
    const dates = [0, 1, 2, 3].map((i) => billingDateAt('2026-01-31', 'monthly', i));
    expect(dates).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });

  it('handles quarterly month-end anchors', () => {
    expect(billingDateAt('2025-11-30', 'quarterly', 1)).toBe('2026-02-28');
    expect(billingDateAt('2025-11-30', 'quarterly', 2)).toBe('2026-05-30');
  });

  it('bills a Feb 29 yearly anchor on Feb 28 in common years and Feb 29 in leap years', () => {
    expect(billingDateAt('2024-02-29', 'yearly', 1)).toBe('2025-02-28');
    expect(billingDateAt('2024-02-29', 'yearly', 4)).toBe('2028-02-29');
  });

  it('rejects negative or fractional indices', () => {
    expect(() => billingDateAt('2026-01-01', 'monthly', -1)).toThrow(RangeError);
    expect(() => billingDateAt('2026-01-01', 'monthly', 1.5)).toThrow(RangeError);
  });
});

describe('nextBillingDate', () => {
  it('returns the anchor when it is today or in the future', () => {
    expect(nextBillingDate('2026-04-07', 'monthly', '2026-04-07')).toBe('2026-04-07');
    expect(nextBillingDate('2026-05-01', 'monthly', '2026-04-07')).toBe('2026-05-01');
  });

  it('counts a charge due today as the next one', () => {
    expect(nextBillingDate('2026-01-07', 'monthly', '2026-04-07')).toBe('2026-04-07');
  });

  it('finds the next occurrence after past charges', () => {
    expect(nextBillingDate('2026-01-07', 'monthly', '2026-04-08')).toBe('2026-05-07');
    expect(nextBillingDate('2026-01-05', 'weekly', '2026-01-20')).toBe('2026-01-26');
    expect(nextBillingDate('2026-01-05', 'weekly', '2026-01-19')).toBe('2026-01-19');
    expect(nextBillingDate('2025-12-15', 'quarterly', '2026-04-01')).toBe('2026-06-15');
    expect(nextBillingDate('2020-06-30', 'yearly', '2026-07-01')).toBe('2027-06-30');
  });

  it('handles month-end anchors around short months', () => {
    expect(nextBillingDate('2026-01-31', 'monthly', '2026-02-01')).toBe('2026-02-28');
    expect(nextBillingDate('2026-01-31', 'monthly', '2026-03-01')).toBe('2026-03-31');
    expect(nextBillingDate('2024-01-31', 'monthly', '2024-02-15')).toBe('2024-02-29');
  });

  it('handles a Feb 29 yearly anchor across leap and common years', () => {
    expect(nextBillingDate('2024-02-29', 'yearly', '2025-01-01')).toBe('2025-02-28');
    expect(nextBillingDate('2024-02-29', 'yearly', '2025-03-01')).toBe('2026-02-28');
    expect(nextBillingDate('2024-02-29', 'yearly', '2027-03-01')).toBe('2028-02-29');
  });

  it('crosses year boundaries', () => {
    expect(nextBillingDate('2025-03-20', 'monthly', '2025-12-21')).toBe('2026-01-20');
  });
});

describe('previousBillingDate', () => {
  it('is the latest billing date on or before the given date', () => {
    expect(previousBillingDate('2026-01-07', 'monthly', '2026-03-05')).toBe('2026-02-07');
    expect(previousBillingDate('2026-01-07', 'monthly', '2026-03-07')).toBe('2026-03-07');
    expect(previousBillingDate('2026-01-05', 'weekly', '2026-01-18')).toBe('2026-01-12');
    expect(previousBillingDate('2025-06-15', 'yearly', '2026-06-14')).toBe('2025-06-15');
  });

  it('keeps month-end and leap-day anchors from drifting', () => {
    expect(previousBillingDate('2026-01-31', 'monthly', '2026-03-30')).toBe('2026-02-28');
    expect(previousBillingDate('2024-02-29', 'yearly', '2025-12-01')).toBe('2025-02-28');
  });

  it('is null before the anchor', () => {
    expect(previousBillingDate('2026-01-07', 'monthly', '2026-01-06')).toBeNull();
  });
});

describe('isBillingDate', () => {
  it('accepts only dates on the schedule, from the anchor on', () => {
    expect(isBillingDate('2026-01-31', 'monthly', '2026-02-28')).toBe(true);
    expect(isBillingDate('2026-01-31', 'monthly', '2026-03-31')).toBe(true);
    expect(isBillingDate('2026-01-31', 'monthly', '2026-03-28')).toBe(false);
    expect(isBillingDate('2026-01-31', 'monthly', '2025-12-31')).toBe(false);
    expect(isBillingDate('2026-01-05', 'weekly', '2026-01-19')).toBe(true);
    expect(isBillingDate('2026-01-05', 'weekly', '2026-01-20')).toBe(false);
  });
});

describe('billingDatesInRange', () => {
  it('lists every charge in an inclusive range', () => {
    expect(billingDatesInRange('2026-01-05', 'weekly', '2026-02-01', '2026-02-28')).toEqual([
      '2026-02-02',
      '2026-02-09',
      '2026-02-16',
      '2026-02-23',
    ]);
    expect(billingDatesInRange('2026-01-31', 'monthly', '2026-01-31', '2026-04-30')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  it('returns nothing before the anchor or for empty ranges', () => {
    expect(billingDatesInRange('2026-06-01', 'monthly', '2026-01-01', '2026-05-31')).toEqual([]);
    expect(billingDatesInRange('2026-01-15', 'monthly', '2026-02-16', '2026-03-14')).toEqual([]);
  });
});

describe('cost normalisation', () => {
  it('knows periods per year', () => {
    expect(billingPeriodsPerYear('weekly')).toBe(52);
    expect(billingPeriodsPerYear('monthly')).toBe(12);
    expect(billingPeriodsPerYear('quarterly')).toBe(4);
    expect(billingPeriodsPerYear('yearly')).toBe(1);
  });

  it('computes exact yearly costs', () => {
    expect(yearlyCost(64900, 'monthly')).toBe(778800);
    expect(yearlyCost(10000, 'weekly')).toBe(520000);
    expect(yearlyCost(30000, 'quarterly')).toBe(120000);
    expect(yearlyCost(149900, 'yearly')).toBe(149900);
  });

  it('normalises to a month, rounding to whole paise', () => {
    expect(normalizeCost(64900, 'monthly', 'month')).toBe(64900);
    expect(normalizeCost(149900, 'yearly', 'month')).toBe(12492); // 12491.67
    expect(normalizeCost(30000, 'quarterly', 'month')).toBe(10000);
    expect(normalizeCost(10000, 'weekly', 'month')).toBe(43333); // 43333.33
  });

  it('normalises to a year without rounding', () => {
    expect(normalizeCost(11900, 'monthly', 'year')).toBe(142800);
  });

  it('returns integers for zero and small amounts', () => {
    expect(normalizeCost(0, 'weekly', 'month')).toBe(0);
    expect(normalizeCost(1, 'yearly', 'month')).toBe(0);
  });
});
