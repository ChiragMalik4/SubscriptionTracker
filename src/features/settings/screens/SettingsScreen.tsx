import Constants from 'expo-constants';

import { Avatar, ListItem, Screen, ScreenHeader } from '@/components/ui';

import { AppearanceSetting } from '../components/AppearanceSetting';
import { CurrencySetting } from '../components/CurrencySetting';
import { ReminderSetting } from '../components/ReminderSetting';
import { SettingsGroup } from '../components/SettingsGroup';
import { SettingsNotice } from '../components/SettingsNotice';
import { useDataManagement } from '../hooks/useDataManagement';

/**
 * Preferences (appearance, currency, reminders) and data management (backup export/import, clear
 * all). The account row is a placeholder until Phase 9.
 */
export function SettingsScreen() {
  const version = Constants.expoConfig?.version ?? '—';
  const { busy, exportData, importData, clearData } = useDataManagement();

  return (
    <Screen>
      <ScreenHeader title="Settings" />
      <SettingsNotice />

      <SettingsGroup>
        <ListItem
          leading={<Avatar icon="person-outline" size="lg" />}
          title="SubTrack"
          subtitle="Manage your account"
        />
      </SettingsGroup>

      <SettingsGroup title="App preferences">
        <AppearanceSetting />
        <CurrencySetting />
        <ReminderSetting />
      </SettingsGroup>

      <SettingsGroup title="Data & backup">
        <ListItem
          leading={<Avatar icon="cloud-upload-outline" />}
          title="Export backup"
          subtitle={busy === 'export' ? 'Preparing…' : 'Save your data as a JSON file'}
          onPress={exportData}
        />
        <ListItem
          divider
          leading={<Avatar icon="download-outline" />}
          title="Import backup"
          subtitle={busy === 'import' ? 'Importing…' : 'Replace all data with a backup file'}
          onPress={importData}
        />
        <ListItem
          divider
          leading={<Avatar icon="trash-outline" />}
          title="Clear all data"
          subtitle={busy === 'clear' ? 'Deleting…' : 'Delete everything on this device'}
          onPress={clearData}
        />
      </SettingsGroup>

      <SettingsGroup title="About">
        <ListItem
          leading={<Avatar icon="information-circle-outline" />}
          title="App version"
          subtitle={`v${version}`}
        />
      </SettingsGroup>
    </Screen>
  );
}
