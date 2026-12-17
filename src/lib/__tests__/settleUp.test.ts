import { netsFromResults, settleUp, type Net } from '../settleUp';

const net = (name: string, cents: number): Net => ({ playerId: name.toLowerCase(), name, cents });
const lines = (nets: Net[]) => settleUp(nets).map((p) => `${p.fromName}>${p.toName}:${p.cents}`);

test("the design doc's example: biggest loser pays the biggest winner first", () => {
  expect(lines([net('Amy', 4000), net('Lucas', 4000), net('Bob', -5500), net('Cara', -2500)])).toEqual([
    'Bob>Amy:4000',
    'Bob>Lucas:1500',
    'Cara>Lucas:2500',
  ]);
});

test('never more than players minus one payments, and everyone ends square', () => {
  const nets = [net('A', 12345), net('B', -2000), net('C', -7345), net('D', 500), net('E', -3500)];
  const pays = settleUp(nets);
  expect(pays.length).toBeLessThanOrEqual(nets.length - 1);
  const after = new Map(nets.map((n) => [n.playerId, n.cents]));
  for (const p of pays) {
    after.set(p.from, (after.get(p.from) ?? 0) + p.cents);
    after.set(p.to, (after.get(p.to) ?? 0) - p.cents);
  }
  expect([...after.values()].every((v) => v === 0)).toBe(true);
});

test('players who broke even are left out', () => {
  expect(lines([net('A', 1000), net('B', 0), net('C', -1000)])).toEqual(['C>A:1000']);
});

test('nobody pays when everyone broke even', () => {
  expect(settleUp([net('A', 0), net('B', 0)])).toEqual([]);
  expect(settleUp([])).toEqual([]);
});

test('a flip: each loser pays the winner the price', () => {
  expect(lines([net('Win', 6000), net('X', -2000), net('Y', -2000), net('Z', -2000)])).toEqual([
    'X>Win:2000',
    'Y>Win:2000',
    'Z>Win:2000',
  ]);
});

test("if results don't add up, the leftover isn't invented", () => {
  expect(lines([net('A', 1000), net('B', -600)])).toEqual(['B>A:600']);
});

test('adds up results across game types per player', () => {
  const nets = netsFromResults(
    [
      { player_id: 'p1', result_cents: 1000 },
      { player_id: 'p1', result_cents: -300 },
      { player_id: 'p2', result_cents: -700 },
    ],
    [
      { id: 'p1', display_name: 'Alice' },
      { id: 'p2', display_name: 'Bob' },
      { id: 'p3', display_name: 'Watcher' },
    ],
  );
  expect(nets).toEqual([
    { playerId: 'p1', name: 'Alice', cents: 700 },
    { playerId: 'p2', name: 'Bob', cents: -700 },
  ]);
});
