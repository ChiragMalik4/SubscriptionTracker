import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import { type SubscriptionFormValues } from '../form/subscriptionForm.schema';
import { SubscriptionForm } from './SubscriptionForm';

jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));

const emptyValues: SubscriptionFormValues = {
  name: '',
  amount: '',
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
});
