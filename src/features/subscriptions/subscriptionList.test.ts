import { buildPaidPayment } from '@/test/paymentFixtures';
import { buildSubscription } from '@/test/subscriptionFixtures';

import { countByStatus, filterAndSortSubscriptions } from './subscriptionList';

const netflix = buildSubscription({ id: 'n', name: 'Netflix', anchorDate: '2026-01-20' });
const spotify = buildSubscription({ id: 's', name: 'Spotify', anchorDate: '2026-01-07' });
const adobe = buildSubscription({ id: 'a', name: 'Adobe', status: 'cancelled' });
const zoom = buildSubscription({ id: 'z', name: 'Zoom', status: 'cancelled' });
const all = [zoom, netflix, adobe, spotify];

describe('filterAndSortSubscriptions', () => {
  it('lists active by next due date, then cancelled by name', () => {
    const names = filterAndSortSubscriptions(all, 'all', []).map((s) => s.name);
    expect(names).toEqual(['Spotify', 'Netflix', 'Adobe', 'Zoom']);
  });

  it('orders by the next unpaid occurrence, so recorded payments move a subscription down', () => {
    const payments = [
      buildPaidPayment({ id: 'p1', subscriptionId: 's', dueDate: '2026-01-07' }),
      buildPaidPayment({ id: 'p2', subscriptionId: 's', dueDate: '2026-02-07' }),
    ];
    // Spotify is next due 7 Mar, Netflix 20 Jan.
    expect(filterAndSortSubscriptions(all, 'active', payments).map((s) => s.name)).toEqual([
      'Netflix',
      'Spotify',
    ]);
  });

  it('filters by status', () => {
    expect(filterAndSortSubscriptions(all, 'active', []).map((s) => s.id)).toEqual(['s', 'n']);
    expect(filterAndSortSubscriptions(all, 'cancelled', []).map((s) => s.id)).toEqual(['a', 'z']);
  });

  it('does not mutate the input', () => {
    const input = [...all];
    filterAndSortSubscriptions(input, 'all', []);
    expect(input).toEqual(all);
  });
});

describe('countByStatus', () => {
  it('counts each filter', () => {
    expect(countByStatus(all)).toEqual({ all: 4, active: 2, cancelled: 2 });
    expect(countByStatus([])).toEqual({ all: 0, active: 0, cancelled: 0 });
  });
});
