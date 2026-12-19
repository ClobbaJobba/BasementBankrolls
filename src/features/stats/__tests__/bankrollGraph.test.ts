import type { BankrollPointRow } from '../../../api/stats';
import {
  axisMoney,
  bestAndWorst,
  changeSince,
  ordinal,
  rankLines,
  sessionResults,
  sparkRange,
  nearestSession,
  sessionResultsAt,
  sessionTimes,
  buildLines,
  currenciesIn,
  filterRows,
  friendPeople,
  graphTitle,
  groupPeople,
  ME,
  ME_COLOR,
  slotStyle,
  toggleFriend,
  valuesAt,
} from '../bankrollGraph';

const row = (p: Partial<BankrollPointRow>): BankrollPointRow => ({
  user_id: 'me',
  display_name: 'Me',
  is_me: true,
  session_id: 's',
  ended_at: '2026-12-01T00:00:00Z',
  group_id: 'g1',
  group_name: 'Friday',
  currency: 'USD',
  is_personal: false,
  result_cents: 0,
  ...p,
});

const rows = [
  row({ session_id: 's1', ended_at: '2026-12-01T00:00:00Z', result_cents: 1000 }),
  row({ session_id: 's2', ended_at: '2026-12-05T00:00:00Z', result_cents: -400, group_id: 'p', group_name: 'Personal', is_personal: true }),
  row({ session_id: 's3', ended_at: '2026-12-03T00:00:00Z', result_cents: 250, group_id: 'g2', group_name: 'Sunday' }),
  row({ session_id: 's4', ended_at: '2026-12-04T00:00:00Z', result_cents: 300, group_id: 'g1' }),
  row({ session_id: 's1', user_id: 'bob', display_name: 'Bob', is_me: false, result_cents: -700 }),
];

test('the filter keeps everything, groups, one group, or personal logs', () => {
  expect(filterRows(rows, { source: 'all' })).toHaveLength(5);
  expect(filterRows(rows, { source: 'groups' }).map((r) => r.session_id)).toEqual(['s1', 's3', 's4', 's1']);
  expect(filterRows(rows, { source: 'groups', groupId: 'g2' }).map((r) => r.session_id)).toEqual(['s3']);
  expect(filterRows(rows, { source: 'personal' }).map((r) => r.session_id)).toEqual(['s2']);
});

test('a group graph lists everyone else by name, each with their own colour and dash', () => {
  const group = [
    row({ user_id: 'z', display_name: 'Zed', is_me: false }),
    row({ user_id: 'a', display_name: 'Amy', is_me: false }),
    row({ user_id: null, person_key: 'deleted:Old Carl', display_name: 'Old Carl', is_me: false }),
    row({}),
  ];
  const people = groupPeople(group);
  expect(people.map((p) => p.name)).toEqual(['Amy', 'Old Carl', 'Zed']);
  expect(people.map((p) => p.key)).toEqual(['a', 'deleted:Old Carl', 'z']);
  expect(new Set(people.map((p) => `${p.color}|${p.dash}`)).size).toBe(3);
});

test('20 people all get a different look before any repeats', () => {
  const looks = new Set(Array.from({ length: 20 }, (_v, i) => JSON.stringify(slotStyle(i))));
  expect(looks.size).toBe(20);
});

test('currencies put the one you play most first', () => {
  const mixed = [row({ currency: 'CAD' }), row({ currency: 'USD' }), row({ currency: 'USD' }), row({ currency: 'EUR', is_me: false })];
  expect(currenciesIn(mixed)).toEqual(['USD', 'CAD', 'EUR']);
});

test('a line starts at zero, steps by each session in time order, and carries the total to the end', () => {
  const start = Date.parse('2026-11-30T00:00:00Z');
  const end = Date.parse('2026-12-10T00:00:00Z');
  const [me, bob] = buildLines(rows, [ME, ...friendPeople([{ id: 'bob', name: 'Bob', slot: 0 }])], 'USD', { start, end });
  expect(me.points.map((p) => p.cents)).toEqual([0, 1000, 1250, 1550, 1150, 1150]);
  expect(me.points[0]).toEqual({ t: start, cents: 0, session: false });
  expect(me.points[me.points.length - 1]).toEqual({ t: end, cents: 1150, session: false });
  expect(me.totalCents).toBe(1150);
  expect(me.sessions).toBe(4);
  expect(me.color).toBe(ME_COLOR);
  expect(bob.points.map((p) => p.cents)).toEqual([0, -700, -700]);
  expect(bob.color).toBe(slotStyle(0).color);
});

test('other currencies are left out of the line', () => {
  const [me] = buildLines([...rows, row({ currency: 'CAD', result_cents: 99999 })], [ME], 'USD', {
    start: 0,
    end: Date.parse('2027-01-01T00:00:00Z'),
  });
  expect(me.totalCents).toBe(1150);
});

test('reading the graph at a day gives each running total so far', () => {
  const lines = buildLines(rows, [ME], 'USD', {
    start: Date.parse('2026-11-30T00:00:00Z'),
    end: Date.parse('2026-12-10T00:00:00Z'),
  });
  expect(valuesAt(lines, Date.parse('2026-12-03T12:00:00Z'))[0].cents).toBe(1250);
  expect(valuesAt(lines, Date.parse('2026-11-30T12:00:00Z'))[0].cents).toBe(0);
});

test('friends keep their colour when someone else is removed, and 10 is the most', () => {
  let picked = toggleFriend([], { id: 'a', name: 'A' });
  picked = toggleFriend(picked, { id: 'b', name: 'B' });
  picked = toggleFriend(picked, { id: 'a', name: 'A' });
  expect(picked).toEqual([{ id: 'b', name: 'B', slot: 1 }]);
  picked = toggleFriend(picked, { id: 'c', name: 'C' });
  expect(picked.find((f) => f.id === 'c')?.slot).toBe(0);
  for (const id of ['d', 'e', 'f', 'g', 'h', 'i', 'j', 'k']) picked = toggleFriend(picked, { id, name: id.toUpperCase() });
  expect(picked).toHaveLength(10);
  expect(new Set(picked.map((f) => f.slot)).size).toBe(10);
  expect(toggleFriend(picked, { id: 'z', name: 'Z' })).toBe(picked);
});

test('axis money is short', () => {
  expect(axisMoney(0, 'USD')).toBe('$0');
  expect(axisMoney(5000, 'USD')).toBe('+$50');
  expect(axisMoney(-120000, 'USD')).toBe('-$1.2k');
  expect(axisMoney(2500000, 'USD')).toBe('+$25k');
});

test('the graph is titled by what it shows, never just "Bankroll"', () => {
  expect(graphTitle({ kind: 'group', groupName: 'Friday Poker' })).toBe('Friday Poker');
  expect(graphTitle({ kind: 'personal', myName: 'Lucas' })).toBe('Lucas');
  expect(graphTitle({ kind: 'friends', myName: 'Lucas', friends: [] })).toBe('Lucas');
  expect(graphTitle({ kind: 'friends', myName: 'Lucas', friends: ['Bob'] })).toBe('You vs Bob');
  expect(graphTitle({ kind: 'friends', myName: 'Lucas', friends: ['Bob', 'Amy'] })).toBe('You vs Bob and Amy');
  expect(graphTitle({ kind: 'friends', myName: 'Lucas', friends: ['Bob', 'Amy', 'Cy', 'Di', 'Ed'] })).toBe('You vs Bob, Amy, Cy and 2 more');
});

describe('scrubbing locks onto logged sessions', () => {
  const line = (id: string, points: [number, number, boolean][]) => ({
    id, name: id, isMe: id === 'me', color: '#fff', points: points.map(([t, cents, session]) => ({ t, cents, session })), totalCents: 0, sessions: 0,
  });
  const lines = [
    line('me', [[0, 0, false], [10, 500, true], [30, -200, true], [100, -200, false]]),
    line('bob', [[0, 0, false], [30, 900, true], [100, 900, false]]),
  ];

  test('every session time once, oldest first, leaving out the line ends', () => {
    expect(sessionTimes(lines)).toEqual([10, 30]);
  });

  test('a touch anywhere snaps to the closest session', () => {
    expect(nearestSession([10, 30], 0)).toBe(10);
    expect(nearestSession([10, 30], 22)).toBe(30);
    expect(nearestSession([10, 30], 95)).toBe(30);
    expect(nearestSession([], 50)).toBeNull();
  });

  test('what each player won or lost in the session it locked onto', () => {
    expect([...sessionResultsAt(lines, 30)]).toEqual([['me', -700], ['bob', 900]]);
    expect([...sessionResultsAt(lines, 10)]).toEqual([['me', 500]]);
  });
});

describe('sparklines', () => {
  const line = (id: string, points: [number, number, boolean][]) => ({
    id, name: id, isMe: id === 'me', color: '#fff',
    points: points.map(([t, cents, session]) => ({ t, cents, session })),
    totalCents: points[points.length - 1][1], sessions: points.filter((p) => p[2]).length,
  });
  const me = line('me', [[0, 0, false], [10, 500, true], [30, -200, true], [60, 300, true], [100, 300, false]]);

  test("each session's own result, and the best and worst of them", () => {
    expect(sessionResults(me)).toEqual([{ t: 10, cents: 500 }, { t: 30, cents: -700 }, { t: 60, cents: 500 }]);
    expect(bestAndWorst(me)).toEqual({ best: 500, worst: -700 });
    expect(bestAndWorst(line('x', [[0, 0, false], [5, 100, true], [9, 100, false]]))).toEqual({ best: 100, worst: null });
  });

  test('the change after a time is what the line moved since then', () => {
    expect(changeSince(me, 40)).toBe(500);
    expect(changeSince(me, 70)).toBe(0);
  });

  test('rows go from the highest total down, and a tie shares a place', () => {
    const ranked = rankLines([line('a', [[0, 0, false], [1, -50, true]]), line('b', [[0, 0, false], [1, 80, true]]), line('c', [[0, 0, false], [1, 80, true]])]);
    expect(ranked.map((r) => [r.line.id, r.place])).toEqual([['b', 1], ['c', 1], ['a', 3]]);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
  });

  test("a sparkline is scaled to the person's own low and high, always with $0 in it", () => {
    expect(sparkRange(me)).toEqual({ lo: -200, hi: 500 });
    expect(sparkRange(line('up', [[0, 0, false], [5, 900, true]]))).toEqual({ lo: 0, hi: 900 });
    expect(sparkRange(line('flat', [[0, 0, false], [9, 0, false]]))).toEqual({ lo: -100, hi: 100 });
  });
});
