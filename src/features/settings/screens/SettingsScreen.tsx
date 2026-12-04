import Constants from 'expo-constants';

import { Avatar, ListItem, Screen, ScreenHeader } from '@/components/ui';
import { APP_CONFIG } from '@/config/app.config';

import { AppearanceSetting } from '../components/AppearanceSetting';
import { SettingsGroup } from '../components/SettingsGroup';

/**
 * Settings layout. Only Appearance is functional in Phase 1; the remaining rows are
 * placeholders wired up in later phases (account: 9, currency/data: 7, notifications: 6).
 */
export function SettingsScreen() {
  const version = Constants.expoConfig?.version ?? '—';

  return (
    <Screen>
      <ScreenHeader title="Settings" />

      <SettingsGroup>
        <ListItem
          leading={<Avatar icon="person-outline" size="lg" />}
          title="SubTrack"
          subtitle="Manage your account"
        />
      </SettingsGroup>

      <SettingsGroup title="App preferences">
        <AppearanceSetting />
        <ListItem
          divider
          leading={<Avatar icon="wallet-outline" />}
          title="Currency"
          subtitle={`${APP_CONFIG.currency} (₹)`}
        />
        <ListItem
          divider
          leading={<Avatar icon="notifications-outline" />}
          title="Notifications"
          subtitle="Renewal reminders"
        />
      </SettingsGroup>

      <SettingsGroup title="Data & backup">
        <ListItem
          leading={<Avatar icon="cloud-upload-outline" />}
          title="Backup & restore"
          subtitle="Keep your data safe"
        />
        <ListItem
          divider
          leading={<Avatar icon="download-outline" />}
          title="Export data"
          subtitle="CSV or JSON"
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
