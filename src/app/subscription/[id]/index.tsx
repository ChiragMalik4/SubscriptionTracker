import { useLocalSearchParams } from 'expo-router';

import { SubscriptionDetailsScreen } from '@/features/subscriptions/screens/SubscriptionDetailsScreen';

export default function SubscriptionDetailsRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SubscriptionDetailsScreen id={id} />;
}
