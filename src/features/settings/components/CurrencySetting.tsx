import { Avatar, type Choice, ListItem, Text } from '@/components/ui';
import { type CurrencyCode, currencySymbol, SUPPORTED_CURRENCIES } from '@/domain/money/money';
import { useCurrency } from '@/store/useSettingsStore';

import { useSaveSettings } from '../hooks/useSaveSettings';
import { SettingChoices } from './SettingChoices';

const OPTIONS: readonly Choice<CurrencyCode>[] = SUPPORTED_CURRENCIES.map((code) => ({
  value: code,
  label: code,
}));

/**
 * Display currency. Only formatting changes: stored amounts are never converted, so the row says
 * so right under the choices.
 */
export function CurrencySetting() {
  const currency = useCurrency();
  const save = useSaveSettings();
  const symbol = currencySymbol(currency);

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
          Amounts aren’t converted.
        </Text>
      </SettingChoices>
    </>
  );
}
