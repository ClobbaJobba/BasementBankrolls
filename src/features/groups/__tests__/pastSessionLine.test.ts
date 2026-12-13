import { pastSessionLine } from '../GroupScreen';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

test('shows who hosted it above when it ran and for how long', () => {
  expect(
    pastSessionLine({ hostName: 'Alice', started_at: '2026-12-14T01:00:00Z', ended_at: '2026-12-14T03:15:00Z' }, 'America/New_York'),
  ).toBe('Hosted by Alice\nDec 13, 8:00 PM – 10:15 PM · 2h 15m');
});

test('leaves out the host if their account is gone', () => {
  expect(pastSessionLine({ hostName: null, started_at: '2026-12-13T20:00:00Z', ended_at: '2026-12-13T22:15:00Z' })).not.toMatch(/Hosted/);
});
