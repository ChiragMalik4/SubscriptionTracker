import { useLocalSearchParams } from 'expo-router';

import { RecordPaymentScreen } from '@/features/subscriptions/screens/RecordPaymentScreen';
import { singleParam } from '@/lib/navigation';

export default function RecordPaymentRoute() {
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  return <RecordPaymentScreen id={singleParam(id)} />;
}
