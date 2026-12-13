import { pastSessionLine, sessionWhen } from '../GroupScreen';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

test('shows who hosted it above the type of game', () => {
  expect(pastSessionLine({ hostName: 'Alice', game_kind: 'poker_cash' })).toBe('Hosted by Alice\nPoker');
  expect(pastSessionLine({ hostName: 'Alice', game_kind: 'flips' })).toBe('Hosted by Alice\nFlips');
});

test('leaves out the host if their account is gone', () => {
  expect(pastSessionLine({ hostName: null, game_kind: 'poker_cash' })).toBe('Poker');
});

test('when it ran and for how long, shown beside the name', () => {
  expect(sessionWhen({ started_at: '2026-12-14T01:00:00Z', ended_at: '2026-12-14T03:15:00Z' }, 'America/New_York')).toBe(
    'Dec 13, 8:00 PM – 10:15 PM · 2h 15m',
  );
  expect(sessionWhen({ started_at: '2026-12-14T01:00:00Z', ended_at: null }, 'America/New_York')).toBe('Started Dec 13, 8:00 PM');
});
