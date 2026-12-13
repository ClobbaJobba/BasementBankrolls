import { addKnownErrors, ApiError, toApiError } from '../rpc';

describe('toApiError', () => {
  test('keeps a known error code raised by the database', () => {
    const e = toApiError({ message: 'username_taken', code: 'P0001' });
    expect(e).toBeInstanceOf(ApiError);
    expect(e.code).toBe('username_taken');
  });
  test('reads the code from the start of a longer message', () => {
    expect(toApiError({ message: 'unknown_game: blackjack' }).code).toBe('unknown_game');
  });
  test('anything unrecognised becomes "unexpected"', () => {
    expect(toApiError({ message: 'connection reset by peer' }).code).toBe('unexpected');
    expect(toApiError(new TypeError('Network request failed')).code).toBe('unexpected');
  });
  test('a permission error becomes "not_allowed"', () => {
    expect(toApiError({ message: 'permission denied for function x', code: '42501' }).code).toBe('not_allowed');
  });
});

test('known errors keep the database detail', () => {
  addKnownErrors(['players_not_cashed_out']);
  const e = toApiError({ message: 'players_not_cashed_out', details: 'Alice, Bob' });
  expect(e).toMatchObject({ code: 'players_not_cashed_out', detail: 'Alice, Bob' });
});
