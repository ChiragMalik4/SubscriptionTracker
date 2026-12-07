import { fireEvent, screen } from '@testing-library/react-native';

import { DEFAULT_SETTINGS } from '@/config/app.config';
import { settingsStore } from '@/store/useSettingsStore';
import { renderWithProviders } from '@/test/render';

import { type SubscriptionFormValues } from '../form/subscriptionForm.schema';
import { SubscriptionForm } from './SubscriptionForm';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));
jest.mock('@/lib/hooks/useToday', () => ({ useToday: () => '2026-04-10' }));

const emptyValues: SubscriptionFormValues = {
  name: '',
  amount: '',
  currency: 'INR',
  billingCycle: 'monthly',
  anchorDate: '2026-04-07',
  category: 'entertainment',
  status: 'active',
  notes: '',
};

async function renderForm(overrides: Partial<Parameters<typeof SubscriptionForm>[0]> = {}) {
  const onSubmit = jest.fn().mockResolvedValue(undefined);
  await renderWithProviders(
    <SubscriptionForm
      initialValues={emptyValues}
      submitLabel="Save subscription"
      onSubmit={onSubmit}
      {...overrides}
    />,
  );
  return { onSubmit };
}

describe('SubscriptionForm', () => {
  it('shows field errors and does not submit invalid values', async () => {
    const { onSubmit } = await renderForm();

    await fireEvent.press(screen.getByRole('button', { name: 'Save subscription' }));

    expect(screen.getByText('Enter a name')).toBeOnTheScreen();
    expect(screen.getByText('Enter an amount')).toBeOnTheScreen();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('clears a field error when that field is edited', async () => {
    await renderForm();
    await fireEvent.press(screen.getByRole('button', { name: 'Save subscription' }));

    await fireEvent.changeText(screen.getByLabelText('Name'), 'Netflix');

    expect(screen.queryByText('Enter a name')).not.toBeOnTheScreen();
    expect(screen.getByText('Enter an amount')).toBeOnTheScreen();
  });

  it('rejects a malformed amount', async () => {
    const { onSubmit } = await renderForm();
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Netflix');
    await fireEvent.changeText(screen.getByLabelText('Amount'), '64.999');

    await fireEvent.press(screen.getByRole('button', { name: 'Save subscription' }));

    expect(screen.getByText('Enter a valid amount, e.g. 649 or 649.50')).toBeOnTheScreen();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits the input with the amount in paise and chosen options', async () => {
    const { onSubmit } = await renderForm();
    await fireEvent.changeText(screen.getByLabelText('Name'), '  Spotify ');
    await fireEvent.changeText(screen.getByLabelText('Amount'), '1,199.50');
    await fireEvent.press(screen.getByRole('button', { name: 'Yearly' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Music' }));
    await fireEvent.changeText(screen.getByLabelText('Notes (optional)'), 'Duo plan');

    await fireEvent.press(screen.getByRole('button', { name: 'Save subscription' }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Spotify',
      amount: 119950,
      currency: 'INR',
      billingCycle: 'yearly',
      anchorDate: '2026-04-07',
      category: 'music',
      status: 'active',
      notes: 'Duo plan',
    });
  });

  it('shows the next billing date derived from the anchor and cycle', async () => {
    await renderForm({ initialValues: { ...emptyValues, anchorDate: '2020-01-31' } });
    expect(screen.getByText(/^Next billing: /)).toBeOnTheScreen();
  });

  it('shows the subscription currency’s symbol on amount fields', async () => {
    await renderForm();
    expect(screen.getByText('₹')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'INR' })).toBeSelected();

    await renderForm({ initialValues: { ...emptyValues, currency: 'EUR' } });
    expect(screen.getByText('€')).toBeOnTheScreen();

    settingsStore.setState({ settings: { ...DEFAULT_SETTINGS, currency: 'AUD' } });
    try {
      // A "$" currency other than the display currency gets a distinct symbol.
      await renderForm({
        initialValues: { ...emptyValues, currency: 'USD' },
        askInitialPayment: true,
      });
      expect(screen.getByText('US$')).toBeOnTheScreen();
    } finally {
      settingsStore.setState({ settings: { ...DEFAULT_SETTINGS } });
    }
  });

  it('clears the amounts when the currency changes, so they are re-entered', async () => {
    const { onSubmit } = await renderForm({ askInitialPayment: true });
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Netflix');
    await fireEvent.changeText(screen.getByLabelText('Amount'), '649');
    await fireEvent.press(screen.getByRole('button', { name: 'Paid' }));
    expect(screen.getByLabelText('Amount paid').props.value).toBe('649');

    await fireEvent.press(screen.getByRole('button', { name: 'USD' }));
    expect(screen.getByLabelText('Amount').props.value).toBe('');
    expect(screen.getByLabelText('Amount paid').props.value).toBe('');
    expect(screen.getAllByText('US$')).toHaveLength(2);

    await fireEvent.press(screen.getByRole('button', { name: 'Save subscription' }));
    expect(screen.getAllByText('Enter an amount')).toHaveLength(2); // price and amount paid
    expect(onSubmit).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Amount'), '12.99');
    await fireEvent.changeText(screen.getByLabelText('Amount paid'), '12.99');
    await fireEvent.press(screen.getByRole('button', { name: 'Save subscription' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1299, currency: 'USD' }),
      expect.objectContaining({ amount: 1299 }),
    );
  });

  it('keeps the amount when the same currency is chosen again', async () => {
    await renderForm();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '649');
    await fireEvent.press(screen.getByRole('button', { name: 'INR' }));
    expect(screen.getByLabelText('Amount').props.value).toBe('649');
  });

  it('shows the status selector only when editing', async () => {
    await renderForm();
    expect(screen.queryByRole('button', { name: 'Cancelled' })).not.toBeOnTheScreen();

    await renderForm({ showStatus: true });
    expect(screen.getByRole('button', { name: 'Cancelled' })).toBeOnTheScreen();
  });

  it('shows a save error when persisting fails, keeping the entered values', async () => {
    const onSubmit = jest.fn().mockRejectedValue(new Error('Disk full'));
    await renderForm({ onSubmit });
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Netflix');
    await fireEvent.changeText(screen.getByLabelText('Amount'), '649');

    await fireEvent.press(screen.getByRole('button', { name: 'Save subscription' }));

    expect(screen.getByText("Couldn't save: Disk full")).toBeOnTheScreen();
    expect(screen.getByLabelText('Name').props.value).toBe('Netflix');
  });

  describe('initial payment (adding)', () => {
    async function fillRequired() {
      await fireEvent.changeText(screen.getByLabelText('Name'), 'Netflix');
      await fireEvent.changeText(screen.getByLabelText('Amount'), '649');
    }
    const input = {
      name: 'Netflix',
      amount: 64900,
      currency: 'INR',
      billingCycle: 'monthly',
      anchorDate: '2026-04-07',
      category: 'entertainment',
      status: 'active',
      notes: '',
    };

    it('is only asked when adding', async () => {
      await renderForm();
      expect(screen.queryByText('Initial payment')).not.toBeOnTheScreen();
    });

    it('must be answered: nothing is assumed', async () => {
      const { onSubmit } = await renderForm({ askInitialPayment: true });
      await fillRequired();
      expect(screen.getByText('For the 7 Apr 2026 billing date')).toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('button', { name: 'Save subscription' }));

      expect(screen.getByText('Choose whether the first payment has been made')).toBeOnTheScreen();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('submits no payment when not paid yet', async () => {
      const { onSubmit } = await renderForm({ askInitialPayment: true });
      await fillRequired();
      await fireEvent.press(screen.getByRole('button', { name: 'Not paid yet' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Save subscription' }));

      expect(onSubmit).toHaveBeenCalledWith(input, null);
      expect(screen.queryByLabelText('Amount paid')).not.toBeOnTheScreen();
    });

    it('submits the payment date and amount when paid, defaulting to the billing date and price', async () => {
      const { onSubmit } = await renderForm({ askInitialPayment: true });
      await fillRequired();
      await fireEvent.press(screen.getByRole('button', { name: 'Paid' }));

      expect(screen.getByLabelText('Amount paid').props.value).toBe('649');
      expect(screen.getAllByText('7 Apr 2026')).toHaveLength(2); // first billing date + paid on
      await fireEvent.changeText(screen.getByLabelText('Amount paid'), '599');
      await fireEvent.press(screen.getByRole('button', { name: 'Save subscription' }));

      expect(onSubmit).toHaveBeenCalledWith(input, {
        status: 'paid',
        paidOn: '2026-04-07',
        amount: 59900,
      });
    });

    it('validates the payment amount', async () => {
      const { onSubmit } = await renderForm({ askInitialPayment: true });
      await fillRequired();
      await fireEvent.press(screen.getByRole('button', { name: 'Paid' }));
      await fireEvent.changeText(screen.getByLabelText('Amount paid'), '0');
      await fireEvent.press(screen.getByRole('button', { name: 'Save subscription' }));

      expect(screen.getByText('Amount must be more than 0')).toBeOnTheScreen();
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });
});
