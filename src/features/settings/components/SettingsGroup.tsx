import { type ReactNode } from 'react';
import { View } from 'react-native';

import { Card, SectionHeader } from '@/components/ui';

type SettingsGroupProps = {
  title?: string;
  children: ReactNode;
};

export function SettingsGroup({ title, children }: SettingsGroupProps) {
  return (
    <View>
      {title ? <SectionHeader title={title} /> : null}
      <Card padding="none">{children}</Card>
    </View>
  );
}
