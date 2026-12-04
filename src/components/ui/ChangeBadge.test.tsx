import { screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import { ChangeBadge } from './ChangeBadge';

describe('ChangeBadge', () => {
  it.each([
    [-12, '12%', 'Down 12% from last month'],
    [8, '8%', 'Up 8% from last month'],
    [0, '0%', 'No change from last month'],
  ])('shows %i as %s with a spoken direction', async (change, label, spoken) => {
    await renderWithProviders(<ChangeBadge change={change} comparedWith="last month" />);
    expect(screen.getByText(label)).toBeOnTheScreen();
    expect(screen.getByLabelText(spoken)).toBeOnTheScreen();
  });
});
