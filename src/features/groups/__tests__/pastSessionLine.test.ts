import { pastSessionLine } from '../GroupScreen';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

test('shows who hosted it above how long it ran', () => {
  expect(pastSessionLine({ hostName: 'Alice', started_at: '2026-12-13T20:00:00Z', ended_at: '2026-12-13T22:15:00Z' })).toMatch(
    /^Hosted by Alice\nPlayed /,
  );
});

test('leaves out the host if their account is gone', () => {
  expect(pastSessionLine({ hostName: null, started_at: '2026-12-13T20:00:00Z', ended_at: '2026-12-13T22:15:00Z' })).toMatch(/^Played /);
});
