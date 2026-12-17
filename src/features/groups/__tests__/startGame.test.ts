import { startGameOptions } from '../GroupScreen';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

test('Start a game offers a live session, then each logged game', () => {
  const options = startGameOptions();
  expect(options[0].title).toBe('Start a live session');
  expect(options[0].route('g1')).toBe('/group/g1/new-session');
  expect(options.slice(1).map((o) => o.route('g1'))).toContain('/group/g1/log/flips');
});
