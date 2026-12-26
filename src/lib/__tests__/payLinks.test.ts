import { payNote, plainAmount, showZelle, venmoLinks } from '../payLinks';

test('Venmo links carry the person, the amount and the note', () => {
  expect(venmoLinks('sam-example', 4005, 'Dec 26')).toEqual({
    app: 'venmo://paycharge?txn=pay&recipients=sam-example&amount=40.05&note=Dec%2026',
    web: 'https://venmo.com/sam-example?txn=pay&amount=40.05&note=Dec%2026',
  });
});

test('the note is only the date', () => {
  expect(payNote(new Date(2026, 11, 26))).toBe('Dec 26');
});

test('amounts are plain numbers, however big', () => {
  expect(plainAmount(5)).toBe('0.05');
  expect(plainAmount(123456)).toBe('1234.56');
});

test('a Zelle phone number is easy to read, and an email is left alone', () => {
  expect(showZelle('5550100142')).toBe('(555) 010-0142');
  expect(showZelle('sam@example.com')).toBe('sam@example.com');
});
