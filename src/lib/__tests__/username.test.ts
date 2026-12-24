import { validateUsername } from '../username';

describe('validateUsername', () => {
  test('lower-cases and trims a valid name', () => {
    expect(validateUsername('  Lucas_W ')).toEqual({ ok: true, username: 'lucas_w' });
  });
  test.each([
    ['ab', 'length'],
    ['a'.repeat(21), 'length'],
    ['1abc', 'start'],
    ['_abc', 'start'],
    ['bad name', 'chars'],
    ['bad-name', 'chars'],
    ['emoji😀', 'chars'],
    ['admin', 'blocked'],
    ['Support', 'blocked'],
    ['BasementPoker', 'blocked'],
    ['basement_poker', 'blocked'],
  ])('rejects %p (%p)', (raw, error) => {
    expect(validateUsername(raw)).toEqual({ ok: false, error });
  });
  test('accepts the longest allowed name', () => {
    expect(validateUsername('a'.repeat(20)).ok).toBe(true);
  });
});
