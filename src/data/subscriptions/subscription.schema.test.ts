import { buildSubscription } from '@/test/subscriptionFixtures';

import { assertValidSubscription, parseSubscription } from './subscription.schema';

describe('subscription schema', () => {
  it('accepts a valid record', () => {
    const record = buildSubscription({ notes: 'Family plan' });
    expect(parseSubscription(record)).toEqual(record);
  });

  it('trims text, drops unknown keys and empty notes', () => {
    const parsed = parseSubscription({
      ...buildSubscription(),
      name: '  Spotify  ',
      notes: '   ',
      legacyField: 42,
    });
    expect(parsed).toEqual(buildSubscription({ name: 'Spotify' }));
    expect(parsed).not.toHaveProperty('notes');
    expect(parsed).not.toHaveProperty('legacyField');
  });

  it.each([
    ['fractional amount', { amount: 649.5 }],
    ['negative amount', { amount: -1 }],
    ['amount as string', { amount: '64900' }],
    ['unknown cycle', { billingCycle: 'daily' }],
    ['impossible date', { anchorDate: '2026-02-30' }],
    ['timestamp as anchor', { anchorDate: '2026-01-07T00:00:00Z' }],
    ['unknown category', { category: 'games' }],
    ['unknown status', { status: 'paused' }],
    ['blank name', { name: '   ' }],
    ['overlong name', { name: 'x'.repeat(81) }],
    ['bad timestamp', { createdAt: 'yesterday' }],
    ['missing id', { id: '' }],
  ])('rejects %s', (_label, overrides) => {
    expect(parseSubscription({ ...buildSubscription(), ...overrides })).toBeNull();
  });

  it('rejects non-objects', () => {
    expect(parseSubscription(null)).toBeNull();
    expect(parseSubscription('netflix')).toBeNull();
  });

  it('reports every problem when asserting', () => {
    expect(() =>
      assertValidSubscription({ ...buildSubscription(), amount: -5, anchorDate: 'soon' }),
    ).toThrow(/amount[\s\S]*anchorDate/);
  });
});
