import { isReminderLeadDays, isThemeSetting, reminderTiming } from './settings';

describe('settings', () => {
  it('builds the reminder timing, or null when reminders are off', () => {
    expect(reminderTiming(3, 540)).toEqual({ daysBefore: 3, minutesOfDay: 540 });
    expect(reminderTiming(0, 540)).toEqual({ daysBefore: 0, minutesOfDay: 540 });
    expect(reminderTiming(null, 540)).toBeNull();
  });

  it('recognises offered lead times and themes only', () => {
    expect([0, 1, 3, 7].every(isReminderLeadDays)).toBe(true);
    expect(isReminderLeadDays(2)).toBe(false);
    expect(isReminderLeadDays('1')).toBe(false);
    expect(['system', 'light', 'dark'].every(isThemeSetting)).toBe(true);
    expect(isThemeSetting('sepia')).toBe(false);
  });
});
