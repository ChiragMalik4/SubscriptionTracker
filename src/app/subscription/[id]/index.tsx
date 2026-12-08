import { useLocalSearchParams } from 'expo-router';

import { SubscriptionDetailsScreen } from '@/features/subscriptions/screens/SubscriptionDetailsScreen';
import { singleParam } from '@/lib/navigation';

export default function SubscriptionDetailsRoute() {
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  return <SubscriptionDetailsScreen id={singleParam(id)} />;
}
