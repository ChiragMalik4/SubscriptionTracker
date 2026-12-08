import { useLocalSearchParams } from 'expo-router';

import { EditSubscriptionScreen } from '@/features/subscriptions/screens/EditSubscriptionScreen';
import { singleParam } from '@/lib/navigation';

export default function EditSubscriptionRoute() {
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  return <EditSubscriptionScreen id={singleParam(id)} />;
}
