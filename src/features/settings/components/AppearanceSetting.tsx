import { Avatar, type Choice, ListItem } from '@/components/ui';
import { type ThemeSetting } from '@/domain/settings/settings';
import { useSettingsStore } from '@/store/useSettingsStore';

import { useSaveSettings } from '../hooks/useSaveSettings';
import { SettingChoices } from './SettingChoices';

const OPTIONS: readonly Choice<ThemeSetting>[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Appearance row with an inline System / Light / Dark selector. */
export function AppearanceSetting() {
  const theme = useSettingsStore((s) => s.settings.theme);
  const save = useSaveSettings();

  return (
    <>
      <ListItem
        leading={<Avatar icon="moon-outline" />}
        title="Appearance"
        subtitle="Light / Dark / System"
      />
      <SettingChoices
        label="Appearance"
        options={OPTIONS}
        value={theme}
        onChange={(value) => save({ theme: value }, 'Couldn’t change appearance')}
      />
    </>
  );
}
