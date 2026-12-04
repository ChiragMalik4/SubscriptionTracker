import { useRouter } from 'expo-router';

import { useToday } from '@/lib/hooks/useToday';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

import { SubscriptionFormScreen } from '../components/SubscriptionFormScreen';
import { createEmptyFormValues } from '../form/subscriptionForm.schema';

export function AddSubscriptionScreen() {
  const router = useRouter();
  const today = useToday();
  const addSubscription = useSubscriptionStore((s) => s.addSubscription);

  return (
    <SubscriptionFormScreen
      initialValues={createEmptyFormValues(today)}
      submitLabel="Save subscription"
      onSubmit={async (input) => {
        await addSubscription(input);
        router.back();
      }}
    />
  );
}
