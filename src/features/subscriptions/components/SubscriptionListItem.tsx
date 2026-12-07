import { Avatar, ListItem } from '@/components/ui';
import { compareIsoDates, type IsoDate } from '@/domain/date/isoDate';
import { type Subscription } from '@/domain/subscription/subscription.types';
import { displayDate } from '@/lib/format';
import { useCurrency } from '@/store/useSettingsStore';

import { pricePerCycle } from '../labels';

type SubscriptionListItemProps = {
  subscription: Subscription;
  /** Next unpaid occurrence (`nextDueDate`); null for cancelled subscriptions. */
  nextDue: IsoDate | null;
  today: IsoDate;
  divider: boolean;
  onPress: () => void;
};

export function SubscriptionListItem({
  subscription,
  nextDue,
  today,
  divider,
  onPress,
}: SubscriptionListItemProps) {
  const currency = useCurrency();
  const { name, amount, billingCycle } = subscription;
  let caption = 'Cancelled';
  if (nextDue !== null) {
    caption =
      compareIsoDates(nextDue, today) < 0
        ? `Overdue since ${displayDate(nextDue)}`
        : `Next: ${displayDate(nextDue)}`;
  }

  return (
    <ListItem
      divider={divider}
      leading={<Avatar name={name} />}
      title={name}
      subtitle={pricePerCycle(amount, billingCycle, currency)}
      caption={caption}
      onPress={onPress}
    />
  );
}
