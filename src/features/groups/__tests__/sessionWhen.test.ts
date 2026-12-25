import { sessionWhen } from '../GroupScreen';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

test('when it ran and for how long, shown beside the name', () => {
  expect(sessionWhen({ started_at: '2026-12-14T01:00:00Z', ended_at: '2026-12-14T03:15:00Z' }, 'America/New_York')).toBe(
    'Dec 13, 8:00 PM – 10:15 PM · 2h 15m',
  );
  expect(sessionWhen({ started_at: '2026-12-14T01:00:00Z', ended_at: null }, 'America/New_York')).toBe('Started Dec 13, 8:00 PM');
});
