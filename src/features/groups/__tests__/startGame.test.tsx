import { fireEvent, render, screen } from '@testing-library/react-native';

import { primaryGameAction } from '../GroupScreen';
import { StartGameScreen, startGameOptions } from '../StartGameScreen';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p), back: jest.fn() },
  useLocalSearchParams: () => ({ id: 'g1' }),
}));

test('Start a game offers each live game, then each logged game', () => {
  const options = startGameOptions();
  expect(options[0]).toMatchObject({ title: 'Poker', live: true });
  expect(options[0].route('g1')).toBe('/group/g1/start/session?game=poker_cash');
  const flip = options.find((o) => !o.live);
  expect(flip?.title).toBe('Flip');
  expect(flip?.route('g1')).toBe('/group/g1/start/log/flips');
});

test('tapping a game goes straight on to setting it up', async () => {
  await render(<StartGameScreen />);
  expect(screen.getByText('Live')).toBeTruthy();
  expect(screen.getByText('Log it')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Flip' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/start/log/flips');
});

test('the main button is Start a game unless a session is live, then Join live session', () => {
  expect(primaryGameAction([])).toEqual({ title: 'Start a game', sessionId: null });
  expect(primaryGameAction(['s2', 's1'])).toEqual({ title: 'Join live session', sessionId: 's2' });
});
