import { render, screen } from '@testing-library/react-native';

import { StatsScreen } from '../StatsScreen';

jest.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
jest.mock('../MyTotalsSection', () => ({
  loadMyTotals: () => Promise.resolve([]),
  MyTotalsSection: () => {
    const { Text } = jest.requireActual('react-native');
    return <Text>Your up/down</Text>;
  },
}));

test('the Stats tab shows your totals', async () => {
  await render(<StatsScreen />);
  expect(screen.getByText('Your up/down')).toBeTruthy();
});
