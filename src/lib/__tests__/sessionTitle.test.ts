import { sessionTitle } from '../sessionTitle';

test('a named session uses its name', () => {
  expect(sessionTitle({ name: 'Big Friday', started_at: '2026-12-13T20:00:00Z' }, 'Friday')).toBe('Big Friday');
});

test('otherwise the preset or group name and the local date', () => {
  // 1 AM UTC on the 14th is still the 13th in New York.
  expect(sessionTitle({ name: null, started_at: '2026-12-14T01:00:00Z' }, 'Friday 10/20', 'America/New_York')).toBe('Friday 10/20 · Dec 13');
});
