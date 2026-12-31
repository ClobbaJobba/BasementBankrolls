import { showZelle } from '../zelle';

test('a Zelle phone number is easy to read, and an email is left alone', () => {
  expect(showZelle('5550100142')).toBe('(555) 010-0142');
  expect(showZelle('sam@example.com')).toBe('sam@example.com');
});
