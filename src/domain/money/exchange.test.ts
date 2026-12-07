import {
  addToTotals,
  convertAmount,
  convertTotals,
  currenciesIn,
  involvesOtherCurrencies,
  rateBetween,
  type RateTable,
  roundMinor,
  scaleTotals,
  sumByCurrency,
} from './exchange';

const table: RateTable = {
  base: 'INR',
  observedOn: '2026-12-04',
  rates: { USD: 0.012, EUR: 0.011, GBP: 0.0095 },
};

describe('roundMinor', () => {
  it('rounds halves away from zero', () => {
    expect(roundMinor(2.5)).toBe(3);
    expect(roundMinor(-2.5)).toBe(-3);
    expect(roundMinor(2.4999)).toBe(2);
  });

  it('never returns negative zero', () => {
    expect(Object.is(roundMinor(-0.2), 0)).toBe(true);
  });
});

describe('rateBetween', () => {
  it('is 1 for the same currency, even without rates', () => {
    expect(rateBetween('USD', 'USD', null)).toBe(1);
  });

  it('reads direct rates from the base and inverts them back to it', () => {
    expect(rateBetween('INR', 'USD', table)).toBe(0.012);
    expect(rateBetween('USD', 'INR', table)).toBeCloseTo(1 / 0.012, 10);
  });

  it('crosses through the base', () => {
    expect(rateBetween('USD', 'EUR', table)).toBeCloseTo(0.011 / 0.012, 12);
  });

  it('is null without rates or for a currency the table lacks', () => {
    expect(rateBetween('INR', 'USD', null)).toBeNull();
    expect(rateBetween('INR', 'AED', table)).toBeNull();
    expect(rateBetween('AED', 'USD', table)).toBeNull();
  });

  it('ignores unusable rates', () => {
    const broken: RateTable = { ...table, rates: { USD: 0, EUR: Number.NaN, GBP: -1 } };
    expect(rateBetween('INR', 'USD', broken)).toBeNull();
    expect(rateBetween('INR', 'EUR', broken)).toBeNull();
    expect(rateBetween('INR', 'GBP', broken)).toBeNull();
  });
});

describe('convertAmount', () => {
  it('converts and rounds to whole minor units', () => {
    // ₹1,499.00 × 0.012 = $17.988 → $17.99
    expect(convertAmount(149900, 'INR', { to: 'USD', rates: table })).toBe(1799);
    // $12.99 ÷ 0.012 = ₹1,082.50 (exactly half) → rounds up
    expect(convertAmount(1299, 'USD', { to: 'INR', rates: table })).toBe(108250);
  });

  it('returns same-currency amounts unchanged without rates', () => {
    expect(convertAmount(64900, 'INR', { to: 'INR', rates: null })).toBe(64900);
  });

  it('is null without a rate', () => {
    expect(convertAmount(1000, 'AED', { to: 'INR', rates: table })).toBeNull();
    expect(convertAmount(1000, 'USD', { to: 'INR', rates: null })).toBeNull();
  });
});

describe('per-currency totals', () => {
  it('sums each currency separately', () => {
    expect(
      sumByCurrency([
        { currency: 'INR', amount: 100 },
        { currency: 'USD', amount: 5 },
        { currency: 'INR', amount: 50 },
      ]),
    ).toEqual({ INR: 150, USD: 5 });
  });

  it('adds to one currency without mutating the original', () => {
    const totals = { INR: 100 };
    expect(addToTotals(totals, 'INR', 1)).toEqual({ INR: 101 });
    expect(addToTotals(totals, 'EUR', 2)).toEqual({ INR: 100, EUR: 2 });
    expect(totals).toEqual({ INR: 100 });
  });

  it('scales every subtotal exactly', () => {
    expect(scaleTotals({ INR: 1200, USD: 6 }, 1 / 12)).toEqual({ INR: 100, USD: 0.5 });
  });

  it('lists non-zero currencies in supported order', () => {
    expect(currenciesIn({ AED: 1, INR: 2, USD: 0 })).toEqual(['INR', 'AED']);
  });

  it('knows whether another currency is involved', () => {
    expect(involvesOtherCurrencies({ INR: 5 }, 'INR')).toBe(false);
    expect(involvesOtherCurrencies({ INR: 5, USD: 1 }, 'INR')).toBe(true);
    expect(involvesOtherCurrencies({ INR: 5, USD: 0 }, 'INR')).toBe(false);
  });
});

describe('convertTotals', () => {
  it('converts every subtotal and rounds once at the end', () => {
    // Each 0.4-paise share would round to 0 on its own; together they make 1.
    const result = convertTotals({ INR: 0.4, USD: 0.4 / (1 / 0.012) }, { to: 'INR', rates: table });
    expect(result).toEqual({ amount: 1, unconverted: {}, complete: true });
  });

  it('keeps the display currency exact without rates', () => {
    expect(convertTotals({ INR: 149900 }, { to: 'INR', rates: null })).toEqual({
      amount: 149900,
      unconverted: {},
      complete: true,
    });
  });

  it('reports subtotals without a rate instead of adding them', () => {
    const result = convertTotals(
      { INR: 100000, AED: 2500.4, USD: 1200 },
      {
        to: 'INR',
        rates: table,
      },
    );
    expect(result.amount).toBe(100000 + 100000);
    expect(result.unconverted).toEqual({ AED: 2500 });
    expect(result.complete).toBe(false);
  });

  it('reports everything as unconverted without rates', () => {
    const result = convertTotals({ USD: 999, EUR: 1 }, { to: 'INR', rates: null });
    expect(result).toEqual({ amount: 0, unconverted: { USD: 999, EUR: 1 }, complete: false });
  });

  it('is an empty, complete zero for no totals', () => {
    expect(convertTotals({}, { to: 'USD', rates: null })).toEqual({
      amount: 0,
      unconverted: {},
      complete: true,
    });
  });
});
