import { useMemo } from 'react';

import { type IsoDate, toIsoDate } from '@/domain/date/isoDate';

/** Today's local calendar date, fixed for the lifetime of the calling screen. */
export function useToday(): IsoDate {
  return useMemo(() => toIsoDate(new Date()), []);
}
