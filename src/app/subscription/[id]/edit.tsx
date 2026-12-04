import { useLocalSearchParams } from 'expo-router';

import { EditSubscriptionScreen } from '@/features/subscriptions/screens/EditSubscriptionScreen';

export default function EditSubscriptionRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EditSubscriptionScreen id={id} />;
}
