import { Avatar, ListItem } from '@/components/ui';
import { nextBillingDate } from '@/domain/billing/billing';
import { type IsoDate } from '@/domain/date/isoDate';
import { type Subscription } from '@/domain/subscription/subscription.types';
import { displayDate } from '@/lib/format';

import { pricePerCycle } from '../labels';

type SubscriptionListItemProps = {
  subscription: Subscription;
  today: IsoDate;
  divider: boolean;
  onPress: () => void;
};

export function SubscriptionListItem({
  subscription,
  today,
  divider,
  onPress,
}: SubscriptionListItemProps) {
  const { name, amount, billingCycle, anchorDate, status } = subscription;
  const caption =
    status === 'active'
      ? `Next: ${displayDate(nextBillingDate(anchorDate, billingCycle, today))}`
      : 'Cancelled';

  return (
    <ListItem
      divider={divider}
      leading={<Avatar name={name} />}
      title={name}
      subtitle={pricePerCycle(amount, billingCycle)}
      caption={caption}
      onPress={onPress}
    />
  );
}
