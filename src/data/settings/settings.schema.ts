import { z } from 'zod';

import { SUPPORTED_CURRENCIES } from '@/domain/money/money';
import {
  type AppSettings,
  REMINDER_LEAD_DAYS,
  THEME_PREFERENCES,
} from '@/domain/settings/settings';

/** Current version of the stored settings envelope `{ version, settings }`. */
export const SETTINGS_DATA_VERSION = 1;

/** Each field validates on its own, so one bad value never resets the others. */
export const settingsFieldSchemas = {
  currency: z.enum(SUPPORTED_CURRENCIES),
  theme: z.enum(THEME_PREFERENCES),
  reminderDaysBefore: z.union([...REMINDER_LEAD_DAYS.map((d) => z.literal(d)), z.null()]),
} satisfies { [K in keyof AppSettings]: z.ZodType<AppSettings[K]> };

/** Strict settings (every field present and valid), for backups and before every write. */
export const settingsSchema = z.object(settingsFieldSchemas);

export const settingsEnvelopeSchema = z.object({
  version: z.int().positive(),
  settings: z.unknown(),
});

export type SettingsFieldParse = {
  settings: AppSettings;
  /** Fields that were missing or invalid and fell back to `defaults`. */
  invalidFields: (keyof AppSettings)[];
};

/** Reads stored settings field by field; missing or invalid fields fall back to `defaults`. */
export function parseSettingsFields(value: unknown, defaults: AppSettings): SettingsFieldParse {
  const record: Record<string, unknown> =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const settings = { ...defaults };
  const invalidFields: (keyof AppSettings)[] = [];
  const read = <K extends keyof AppSettings>(key: K) => {
    const result = settingsFieldSchemas[key].safeParse(record[key]);
    if (result.success) settings[key] = result.data as AppSettings[K];
    else invalidFields.push(key);
  };
  read('currency');
  read('theme');
  read('reminderDaysBefore');
  return { settings, invalidFields };
}
