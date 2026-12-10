import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { renderWithProviders } from '@/test/render';

import { DateField } from './DateField';

jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: jest.fn(() => null),
  DateTimePickerAndroid: { open: jest.fn() },
}));

const value = new Date(2026, 3, 7);
const picked = new Date(2026, 3, 9);

async function renderField(onChange = jest.fn()) {
  await renderWithProviders(
    <DateField label="Start date" value={value} displayValue="7 Apr 2026" onChange={onChange} />,
  );
  return onChange;
}

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

describe('DateField', () => {
  it('describes itself for screen readers', async () => {
    await renderField();
    expect(screen.getByRole('button', { name: 'Start date, 7 Apr 2026' })).toBeOnTheScreen();
  });

  it('opens the native date dialog on Android and passes the chosen date on', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const onChange = await renderField();
    await fireEvent.press(screen.getByRole('button', { name: 'Start date, 7 Apr 2026' }));

    expect(DateTimePickerAndroid.open).toHaveBeenCalledWith(
      expect.objectContaining({ value, mode: 'date' }),
    );
    const [{ onValueChange }] = (DateTimePickerAndroid.open as jest.Mock).mock.calls[0] as [
      { onValueChange: (event: unknown, date: Date) => void },
    ];
    onValueChange({}, picked);
    expect(onChange).toHaveBeenCalledWith(picked);
    // No inline calendar on Android.
    expect(DateTimePicker).not.toHaveBeenCalled();
  });

  it('toggles an inline calendar on iOS and closes it once a date is chosen', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const onChange = await renderField();
    await fireEvent.press(screen.getByRole('button', { name: 'Start date, 7 Apr 2026' }));

    expect(DateTimePickerAndroid.open).not.toHaveBeenCalled();
    const picker = DateTimePicker as unknown as jest.Mock;
    expect(picker).toHaveBeenLastCalledWith(
      expect.objectContaining({ value, mode: 'date', display: 'inline' }),
      undefined,
    );
    const { onValueChange } = picker.mock.calls.at(-1)![0] as {
      onValueChange: (event: unknown, date: Date) => void;
    };
    picker.mockClear();
    await act(async () => onValueChange({}, picked));
    expect(onChange).toHaveBeenCalledWith(picked);
    // Closed: the calendar isn't rendered again.
    expect(picker).not.toHaveBeenCalled();
  });
});
