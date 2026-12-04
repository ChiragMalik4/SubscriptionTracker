import { useLocalSearchParams } from 'expo-router';

import { RecordPaymentScreen } from '@/features/subscriptions/screens/RecordPaymentScreen';

export default function RecordPaymentRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RecordPaymentScreen id={id} />;
}
