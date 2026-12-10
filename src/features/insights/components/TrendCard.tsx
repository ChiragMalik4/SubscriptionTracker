import { View } from 'react-native';

import { BarChart, Card, SectionHeader } from '@/components/ui';
import { type MonthlyCharges } from '@/domain/subscription/spending';

import { toBars } from './SpendSummaryCard';

/** "Monthly trend": paid totals for the last 12 months. */
export function TrendCard({ trend }: { trend: readonly MonthlyCharges[] }) {
  return (
    <View>
      <SectionHeader title="Monthly trend" />
      <Card>
        <BarChart data={toBars(trend)} height={64} showLabels={false} />
      </Card>
    </View>
  );
}
