import { useRouter } from 'expo-router';

import { useToday } from '@/lib/hooks/useToday';
import { askForRemindersIfUndetermined } from '@/notifications/reminderPermission';
import { useCurrency } from '@/store/useSettingsStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

import { SubscriptionFormScreen } from '../components/SubscriptionFormScreen';
import { createEmptyFormValues } from '../form/subscriptionForm.schema';

export function AddSubscriptionScreen() {
  const router = useRouter();
  const today = useToday();
  const displayCurrency = useCurrency();
  const addSubscription = useSubscriptionStore((s) => s.addSubscription);

  return (
    <SubscriptionFormScreen
      initialValues={createEmptyFormValues(today, displayCurrency)}
      submitLabel="Save subscription"
      askInitialPayment
      onSubmit={async (input, initialPayment) => {
        // Saved atomically with the subscription when it was paid; nothing is assumed otherwise.
        await addSubscription(input, initialPayment ?? null);
        router.back();
        // Ask for notification permission once, after an active subscription is saved.
        if (input.status === 'active') void askForRemindersIfUndetermined();
      }}
    />
  );
}
