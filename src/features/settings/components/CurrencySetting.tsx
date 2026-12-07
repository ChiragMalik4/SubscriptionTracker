import { useState } from 'react';

import { Avatar, Button, type Choice, ListItem, Text } from '@/components/ui';
import { type CurrencyCode, currencySymbol, SUPPORTED_CURRENCIES } from '@/domain/money/money';
import { ratesNote } from '@/lib/format';
import { refreshRates, useConversion } from '@/store/useExchangeRateStore';
import { useCurrency } from '@/store/useSettingsStore';

import { useSaveSettings } from '../hooks/useSaveSettings';
import { SettingChoices } from './SettingChoices';

const OPTIONS: readonly Choice<CurrencyCode>[] = SUPPORTED_CURRENCIES.map((code) => ({
  value: code,
  label: code,
}));

const REFRESH_FAILED = 'Couldn’t get exchange rates. Check your connection and try again.';

/**
 * Display currency: amounts in other currencies are converted into it for display; stored amounts
 * never change. Shows the rates in use, lets the user refresh them, and says what is sent.
 */
export function CurrencySetting() {
  const currency = useCurrency();
  const save = useSaveSettings();
  const symbol = currencySymbol(currency);
  const { view, foreign } = useConversion();
  const [refreshFailed, setRefreshFailed] = useState(false);

  async function refresh() {
    setRefreshFailed(false);
    const outcome = await refreshRates(currency, foreign);
    setRefreshFailed(outcome === 'failed');
  }

  return (
    <>
      <ListItem
        divider
        leading={<Avatar icon="wallet-outline" />}
        title="Currency"
        subtitle={symbol === currency ? currency : `${currency} (${symbol})`}
      />
      <SettingChoices
        label="Currency"
        options={OPTIONS}
        value={currency}
        onChange={(value) => save({ currency: value }, 'Couldn’t change currency')}
      >
        <Text variant="caption" tone="secondary">
          Totals are shown in this currency. Subscriptions and payments in other currencies are
          converted at the latest exchange rates; saved amounts never change.
        </Text>
        {foreign.length > 0 ? (
          <>
            <Text variant="caption" tone="secondary">
              {ratesNote(view)}
            </Text>
            {refreshFailed ? (
              <Text variant="caption" tone="danger">
                {REFRESH_FAILED}
              </Text>
            ) : null}
            <Button
              label="Refresh rates"
              icon="refresh-outline"
              variant="secondary"
              loading={view.refreshing}
              disabled={view.refreshing}
              onPress={() => void refresh()}
            />
            <Text variant="caption" tone="secondary">
              Rates come from Frankfurter (frankfurter.dev). Only currency codes are sent — never
              your subscriptions or amounts.
            </Text>
          </>
        ) : (
          <Text variant="caption" tone="secondary">
            Everything is in {currency}, so no exchange rates are needed.
          </Text>
        )}
      </SettingChoices>
    </>
  );
}
