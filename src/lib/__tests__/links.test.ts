import { joinCodeFrom, joinLink } from '../links';

test('the shared link carries the code after the #', () => {
  expect(joinLink('K7Q2MX')).toBe('https://clobbajobba.github.io/BasementBankrolls/join/#K7Q2MX');
});

test('the code is read from links that open the app, and nothing else', () => {
  expect(joinCodeFrom('basementbankrolls://join/k7q2mx')).toBe('K7Q2MX');
  expect(joinCodeFrom('exp://192.168.1.4:8081/--/join/K7Q2MX')).toBe('K7Q2MX');
  expect(joinCodeFrom('basementbankrolls://join/K7Q2MX99')).toBeNull();
  expect(joinCodeFrom('basementbankrolls://session/K7Q2MX')).toBeNull();
  expect(joinCodeFrom(null)).toBeNull();
});
