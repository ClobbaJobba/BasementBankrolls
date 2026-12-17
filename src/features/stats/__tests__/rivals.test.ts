import type { RivalRow, RivalrySessionRow } from '../../../api/stats';
import { buildLines, ME } from '../bankrollGraph';
import {
  recordHeadline,
  recordText,
  rivalPerson,
  rivalryCurrencies,
  rivalryDomain,
  rivalryGraphRows,
  rivalsFor,
  sortRivals,
  summarizeRivalry,
} from '../rivals';

const rival = (p: Partial<RivalRow>): RivalRow => ({
  user_id: 'u',
  display_name: 'U',
  username: 'u',
  avatar_url: null,
  currency: 'USD',
  sessions: 1,
  wins: 0,
  losses: 0,
  ties: 0,
  my_net_cents: 0,
  their_net_cents: 0,
  best_margin_cents: null,
  worst_margin_cents: null,
  last_played_at: '2026-12-01T00:00:00Z',
  ...p,
});

const shared = (p: Partial<RivalrySessionRow>): RivalrySessionRow => ({
  session_id: 's',
  title: 'Friday',
  started_at: '2026-12-01T20:00:00Z',
  ended_at: '2026-12-02T01:00:00Z',
  group_id: 'g',
  group_name: 'Friday',
  currency: 'USD',
  my_result_cents: 0,
  their_result_cents: 0,
  ...p,
});

describe('recordText', () => {
  it('shows wins and losses, and ties only when there are some', () => {
    expect(recordText({ wins: 7, losses: 4, ties: 0 })).toBe('7–4');
    expect(recordText({ wins: 7, losses: 4, ties: 1 })).toBe('7–4–1');
  });
});

describe('recordHeadline', () => {
  it('reads from your side', () => {
    expect(recordHeadline({ wins: 7, losses: 4, ties: 0 }, 'Bob')).toBe("You're 7–4 vs Bob");
    expect(recordHeadline({ wins: 2, losses: 5, ties: 0 }, 'Bob')).toBe("You're 2–5 vs Bob");
    expect(recordHeadline({ wins: 3, losses: 3, ties: 1 }, 'Bob')).toBe('You and Bob are level at 3–3–1');
  });
});

describe('sortRivals and rivalsFor', () => {
  const bob = rival({ user_id: 'bob', display_name: 'Bob', sessions: 10, wins: 7, losses: 3, my_net_cents: 500, their_net_cents: -500 });
  const amy = rival({ user_id: 'amy', display_name: 'Amy', sessions: 4, wins: 1, losses: 3, my_net_cents: -200, their_net_cents: 300 });
  const cy = rival({ user_id: 'cy', display_name: 'Cy', sessions: 4, wins: 2, losses: 2, last_played_at: '2026-12-10T00:00:00Z' });

  it('most played: sessions together, then most recent', () => {
    expect(sortRivals([amy, bob, cy], 'played').map((r) => r.user_id)).toEqual(['bob', 'cy', 'amy']);
  });

  it('you beat: only people you lead, best record first', () => {
    expect(rivalsFor([amy, bob, cy], 'beat').map((r) => r.user_id)).toEqual(['bob']);
  });

  it('beat you: only people who lead you', () => {
    expect(rivalsFor([amy, bob, cy], 'lost').map((r) => r.user_id)).toEqual(['amy']);
  });
});

describe('summarizeRivalry', () => {
  const rows = [
    shared({ session_id: 'a', ended_at: '2026-12-02T01:00:00Z', my_result_cents: 700, their_result_cents: -700 }),
    shared({ session_id: 'b', ended_at: '2026-12-06T01:00:00Z', my_result_cents: -500, their_result_cents: 500 }),
    shared({ session_id: 'c', ended_at: '2026-12-09T01:00:00Z', my_result_cents: 200, their_result_cents: 200 }),
    shared({ session_id: 'd', currency: 'EUR', my_result_cents: 400, their_result_cents: -400 }),
  ];

  it('adds up one currency: record, both nets, best and worst nights, last played', () => {
    const s = summarizeRivalry(rows, 'USD');
    expect([s.sessions, s.wins, s.losses, s.ties]).toEqual([3, 1, 1, 1]);
    expect([s.myNetCents, s.theirNetCents]).toEqual([400, 0]);
    expect(s.best?.session.session_id).toBe('a');
    expect(s.best?.marginCents).toBe(1400);
    expect(s.worst?.marginCents).toBe(-1000);
    expect(s.lastPlayedAt).toBe('2026-12-09T01:00:00Z');
  });

  it('keeps currencies apart, most played first', () => {
    expect(rivalryCurrencies(rows)).toEqual(['USD', 'EUR']);
    expect(summarizeRivalry(rows, 'EUR').sessions).toBe(1);
  });
});

describe('the two-line graph', () => {
  it('draws your line and theirs from the shared sessions only', () => {
    const rows = [
      shared({ session_id: 'a', ended_at: '2026-12-02T01:00:00Z', my_result_cents: 700, their_result_cents: -700 }),
      shared({ session_id: 'b', ended_at: '2026-12-06T01:00:00Z', my_result_cents: -500, their_result_cents: 500 }),
    ];
    const lines = buildLines(rivalryGraphRows(rows, { id: 'bob', name: 'Bob' }), [ME, rivalPerson('bob', 'Bob')], 'USD', {
      start: Date.parse('2026-12-01T00:00:00Z'),
      end: Date.parse('2026-12-10T00:00:00Z'),
    });
    expect(lines.map((l) => [l.name, l.totalCents, l.sessions])).toEqual([
      ['You', 200, 2],
      ['Bob', -200, 2],
    ]);
  });

  it('for All time, starts on the day of the first shared session', () => {
    const now = Date.parse('2026-12-17T12:00:00Z');
    const d = rivalryDomain({}, '2026-12-02T15:00:00Z', now);
    expect(new Date(d.start).getDate()).toBe(new Date('2026-12-02T15:00:00Z').getDate());
    expect(d.end).toBe(now);
    expect(rivalryDomain({ from: '2026-12-01T00:00:00Z' }, undefined, now).start).toBe(Date.parse('2026-12-01T00:00:00Z'));
  });
});
