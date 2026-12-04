import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { type IsoDate, toIsoDate } from '@/domain/date/isoDate';

const readToday = () => toIsoDate(new Date());

/** Milliseconds until the next local midnight (plus a small margin past it). */
function msUntilTomorrow(now: Date): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return midnight.getTime() - now.getTime() + 1000;
}

/**
 * Today's local calendar date. Tab screens stay mounted for days, so it rolls over at local
 * midnight and is re-read whenever the app returns to the foreground (timers don't run while
 * the app is suspended). Re-renders only when the date actually changes.
 */
export function useToday(): IsoDate {
  const [today, setToday] = useState(readToday);

  useEffect(() => {
    const refresh = () => setToday(readToday());
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    // Re-armed after every change of `today`.
    const timer = setTimeout(() => setToday(readToday()), msUntilTomorrow(new Date()));
    return () => clearTimeout(timer);
  }, [today]);

  return today;
}
