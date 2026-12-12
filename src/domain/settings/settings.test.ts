import { reminderTiming } from './settings';

describe('settings', () => {
  it('builds the reminder timing, or null when reminders are off', () => {
    expect(reminderTiming(3, 540)).toEqual({ daysBefore: 3, minutesOfDay: 540 });
    expect(reminderTiming(0, 540)).toEqual({ daysBefore: 0, minutesOfDay: 540 });
    expect(reminderTiming(null, 540)).toBeNull();
  });
});
