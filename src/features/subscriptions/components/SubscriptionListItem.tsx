import { Avatar, ListItem } from '@/components/ui';
import { compareIsoDates, type IsoDate } from '@/domain/date/isoDate';
import { convertAmount } from '@/domain/money/exchange';
import { type Subscription } from '@/domain/subscription/subscription.types';
import { displayDate } from '@/lib/format';
import { useConversion } from '@/store/useExchangeRateStore';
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
  const { conversion } = useConversion();
  const { name, amount, billingCycle, currency: own } = subscription;
  let schedule = 'Cancelled';
  if (nextDue !== null) {
    schedule =
      compareIsoDates(nextDue, today) < 0
        ? `Overdue since ${displayDate(nextDue)}`
        : `Next: ${displayDate(nextDue)}`;
  }

  // Like the Home upcoming list: the price in the display currency first, the price as charged
  // second. Without a rate the original price stays primary (never with the display symbol).
  const original = pricePerCycle(amount, billingCycle, own, currency);
  let subtitle = original;
  let caption = schedule;
  if (own !== currency) {
    const converted = convertAmount(amount, own, conversion);
    if (converted !== null) {
      subtitle = pricePerCycle(converted, billingCycle, currency, currency);
      caption = `${original} · ${schedule}`;
    } else {
      caption = `Not converted · ${schedule}`;
    }
  }

  return (
    <ListItem
      divider={divider}
      leading={<Avatar name={name} />}
      title={name}
      subtitle={subtitle}
      caption={caption}
      onPress={onPress}
    />
  );
}
