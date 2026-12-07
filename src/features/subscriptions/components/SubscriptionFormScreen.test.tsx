import { fireEvent, screen } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

import { renderWithProviders } from '@/test/render';

import { type SubscriptionFormValues } from '../form/subscriptionForm.schema';
import { type useScrollIntoViewOnFocus } from '../hooks/useScrollIntoViewOnFocus';
import { SubscriptionFormScreen } from './SubscriptionFormScreen';

const HEADER_HEIGHT = 100;
const mockHook: { current: ReturnType<typeof useScrollIntoViewOnFocus> | null } = { current: null };

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 100 }));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));
// Expose KeyboardAvoidingView's props as a host view so they can be asserted.
jest.mock('react-native/Libraries/Components/Keyboard/KeyboardAvoidingView', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: (props: object) => <View testID="kav" {...props} /> };
});
// Use the real hook, but keep a handle on what it returns (its ScrollView ref).
jest.mock('../hooks/useScrollIntoViewOnFocus', () => {
  const actual = jest.requireActual('../hooks/useScrollIntoViewOnFocus');
  return {
    ...actual,
    useScrollIntoViewOnFocus: (options: { margin: number }) =>
      (mockHook.current = actual.useScrollIntoViewOnFocus(options)),
  };
});

const values: SubscriptionFormValues = {
  name: '',
  amount: '',
  currency: 'INR',
  billingCycle: 'monthly',
  anchorDate: '2026-04-07',
  category: 'entertainment',
  status: 'active',
  notes: '',
};

async function renderScreen() {
  await renderWithProviders(
    <SubscriptionFormScreen initialValues={values} submitLabel="Save" onSubmit={jest.fn()} />,
  );
  const scrollTo = mockHook.current?.scrollRef.current?.scrollTo as jest.Mock;
  scrollTo.mockClear();
  return { scrollTo };
}

afterEach(() => jest.restoreAllMocks());

describe('SubscriptionFormScreen keyboard handling', () => {
  it('avoids the keyboard with padding on every platform, offset by the header height', async () => {
    await renderScreen();
    expect(screen.getByTestId('kav').props).toMatchObject({
      behavior: 'padding',
      keyboardVerticalOffset: HEADER_HEIGHT,
    });
  });

  it('scrolls the form when Notes is focused with the keyboard open', async () => {
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    const { scrollTo } = await renderScreen();

    await fireEvent(screen.getByLabelText('Notes (optional)'), 'focus');

    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ animated: true }));
  });

  it('does not scroll for other fields', async () => {
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    const { scrollTo } = await renderScreen();

    await fireEvent(screen.getByLabelText('Name'), 'focus');

    expect(scrollTo).not.toHaveBeenCalled();
  });
});
