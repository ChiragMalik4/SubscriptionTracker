import { StyleSheet, View } from 'react-native';

import { Badge, Card, ListItem, SectionHeader, Text } from '@/components/ui';
import { type IsoDate } from '@/domain/date/isoDate';
import { CATEGORY_LABELS } from '@/domain/subscription/subscription';
import { displayDate, money, moneyIn, monthTitle } from '@/lib/format';
import { useCurrency } from '@/store/useSettingsStore';
import { useThemedStyles } from '@/theme';

import { type FailedRecord, type PaidRecord } from '../monthHistory';

type PaymentRecordListProps = {
  month: IsoDate;
  paid: readonly PaidRecord[];
  failed: readonly FailedRecord[];
  /** Opens a subscription; offered only for records whose subscription still exists. */
  onOpenSubscription: (subscriptionId: string) => void;
};

/**
 * A month's payment records: successful payments, then failed attempts in their own section (never
 * counted). Each row shows the name and category saved with the payment.
 */
export function PaymentRecordList({
  month,
  paid,
  failed,
  onOpenSubscription,
}: PaymentRecordListProps) {
  const currency = useCurrency();
  const styles = useThemedStyles(createStyles);
  const open = (record: PaidRecord | FailedRecord) =>
    record.subscriptionExists ? () => onOpenSubscription(record.payment.subscriptionId) : undefined;

  let emptyText = `No payments recorded in ${monthTitle(month)}.`;
  if (failed.length > 0) emptyText = `No successful payments in ${monthTitle(month)}.`;

  return (
    <>
      <View>
        <SectionHeader title="Payments" />
        <Card padding={paid.length > 0 ? 'none' : 'default'}>
          {paid.length > 0 ? (
            paid.map((record, index) => {
              const { payment, converted } = record;
              const original = moneyIn(payment.amount, payment.currency, currency);
              // Like the Subscriptions list: the display-currency amount first, the amount as
              // charged second; without a rate the original amount stays primary.
              let amount = original;
              let caption: string | undefined;
              if (payment.currency !== currency) {
                if (converted !== null) {
                  amount = money(converted, currency);
                  caption = `${original} as charged`;
                } else {
                  caption = 'Not converted';
                }
              }
              return (
                <ListItem
                  key={payment.id}
                  divider={index > 0}
                  title={payment.subscriptionName}
                  subtitle={`Paid ${displayDate(payment.paidOn)} · ${CATEGORY_LABELS[payment.category]}`}
                  {...(caption ? { caption } : {})}
                  trailing={
                    <Text variant="bodySmall" tabular>
                      {amount}
                    </Text>
                  }
                  {...withPress(open(record))}
                />
              );
            })
          ) : (
            <Text variant="bodySmall" tone="secondary" style={styles.center}>
              {emptyText}
            </Text>
          )}
        </Card>
      </View>

      {failed.length > 0 ? (
        <View>
          <SectionHeader title="Failed attempts" />
          <Card padding="none">
            {failed.map((record, index) => {
              const { payment } = record;
              return (
                <ListItem
                  key={payment.id}
                  divider={index > 0}
                  title={payment.subscriptionName}
                  subtitle={`Failed attempt ${displayDate(payment.attemptedOn)} · ${CATEGORY_LABELS[payment.category]}`}
                  caption={`${moneyIn(payment.amount, payment.currency, currency)} · Not counted in spending`}
                  trailing={<Badge label="Failed" />}
                  {...withPress(open(record))}
                />
              );
            })}
          </Card>
        </View>
      ) : null}
    </>
  );
}

/** `onPress` only when there is somewhere to go (exactOptionalPropertyTypes). */
const withPress = (onPress: (() => void) | undefined) => (onPress ? { onPress } : {});

const createStyles = () =>
  StyleSheet.create({
    center: {
      textAlign: 'center',
    },
  });
