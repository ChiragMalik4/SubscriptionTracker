import { useRouter } from 'expo-router';

import { EmptyState, LoadingState, Screen } from '@/components/ui';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

import { SubscriptionFormScreen } from '../components/SubscriptionFormScreen';
import { toFormValues } from '../form/subscriptionForm.schema';
import { useSubscription } from '../hooks/useSubscription';

export function EditSubscriptionScreen({ id }: { id: string }) {
  const router = useRouter();
  const { subscription, isLoading } = useSubscription(id);
  const updateSubscription = useSubscriptionStore((s) => s.updateSubscription);

  if (subscription) {
    return (
      <SubscriptionFormScreen
        initialValues={toFormValues(subscription)}
        submitLabel="Save changes"
        showStatus
        onSubmit={async (input) => {
          await updateSubscription(id, input);
          router.back();
        }}
      />
    );
  }

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      {isLoading ? (
        <LoadingState />
      ) : (
        <EmptyState
          icon="help-circle-outline"
          title="Subscription not found"
          message="It may have been deleted."
          action={{ label: 'Go back', onPress: () => router.back() }}
        />
      )}
    </Screen>
  );
}
