import type { SessionPlayer, SessionResult } from '../../../api/types';
import { resultsByPlayer } from '../sessionResults';

const player = (id: string) => ({ id, display_name: id }) as SessionPlayer;
const row = (player_id: string, game_kind: string, result_cents: number) => ({ player_id, game_kind, result_cents }) as SessionResult;

test('adds each player’s games together and sorts winners first', () => {
  const lines = resultsByPlayer(
    [player('a'), player('b'), player('c')],
    [row('a', 'poker_cash', -2900), row('a', 'flips', -500), row('b', 'poker_cash', 500), row('c', 'flips', 500)],
  );
  expect(lines.map((l) => [l.player.id, l.total])).toEqual([
    ['b', 500],
    ['c', 500],
    ['a', -3400],
  ]);
  expect(lines[2].byGame).toEqual({ poker_cash: -2900, flips: -500 });
});

test('a player with no saved rows shows 0', () => {
  expect(resultsByPlayer([player('a')], [])[0]).toMatchObject({ total: 0, byGame: {} });
});
