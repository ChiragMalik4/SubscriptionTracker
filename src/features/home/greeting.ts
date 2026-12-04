/** Time-of-day greeting for the dashboard header. `hour` is 0–23 in local time. */
export function getGreeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}
