import { sessionTitle } from '../sessionTitle';

test('a named session uses its name', () => {
  expect(sessionTitle({ name: 'Big Friday' }, 'Friday')).toBe('Big Friday');
});

test('otherwise the preset or group name, with no date added', () => {
  expect(sessionTitle({ name: null }, 'Friday 10/20')).toBe('Friday 10/20');
});
