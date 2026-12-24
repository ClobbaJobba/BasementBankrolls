import type { BoardRow, GroupRivalry, Season } from '../../../api/groupPage';
import { visibilityQuestion } from '../GroupPrivacyScreen';
import { nightHeadline } from '../GroupNightPosts';
import { ordinal } from '../../../lib/ordinal';
import { currentSeason, daysText, dayFrom, dayText, gapText, rivalryText, seasonLine, seasonWeek } from '../seasons';
import { defaultSeasonDates, seasonErrorText } from '../SeasonsScreen';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const season = (name: string, from: Date, last: Date, leader: string | null = null): Season => ({
  id: name,
  name,
  startsOn: dayText(from),
  endsOn: dayText(last),
  startsAt: from.toISOString(),
  endsAt: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1).toISOString(),
  nights: 1,
  leader,
});
const winter = season('Winter 2027', at(2027, 1, 4), at(2027, 3, 19), 'Ryan');
const fall = season('Fall 2026', at(2026, 9, 21), at(2026, 12, 11), 'Jess');

test('the season on now includes its last evening', () => {
  expect(currentSeason([winter, fall], new Date(2027, 2, 19, 23, 30))).toBe(winter);
  expect(currentSeason([winter, fall], at(2027, 3, 20))).toBeNull();
});

test('each season says its dates and how it stands', () => {
  const now = at(2027, 2, 11);
  expect(seasonLine(winter, now)).toBe('Jan 4 – Mar 19 · on now · Ryan leads');
  expect(seasonLine(fall, now)).toBe('Sep 21 – Dec 11, 2026 · won by Jess');
  expect(seasonLine(season('Spring', at(2027, 3, 29), at(2027, 6, 11)), now)).toBe('Mar 29 – Jun 11 · not started');
  expect(seasonWeek(winter, now)).toBe('Winter 2027 · week 6');
  expect(seasonWeek(fall, now)).toBe('Fall 2026');
  expect(daysText(at(2026, 12, 20), at(2027, 1, 5), now)).toBe('Dec 20, 2026 – Jan 5, 2027');
});

test('days keep to the day they name', () => {
  expect(dayFrom('2027-01-04').getDate()).toBe(4);
  expect(dayText(at(2027, 1, 4))).toBe('2027-01-04');
});

test('a new season starts after the last one, or today', () => {
  const now = at(2027, 2, 11);
  expect(defaultSeasonDates([winter], now)).toEqual({ from: at(2027, 3, 20), to: at(2027, 5, 28) });
  expect(defaultSeasonDates([fall], now).from).toEqual(now);
  expect(seasonErrorText({ code: 'season_overlaps', detail: 'Winter 2027' })).toMatch(/overlap Winter 2027/);
});

test('ordinals', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 102, 111].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '102nd', '111th']);
});

test('the gap is to the next result up, or down when you lead', () => {
  const rows = [
    { who: 'a', name: 'Ann', cents: 500 },
    { who: 'b', name: 'Bo', cents: 200 },
    { who: 'c', name: 'Cy', cents: 200 },
  ] as BoardRow[];
  expect(gapText(rows, 'c')).toEqual({ cents: 300, text: 'behind Ann' });
  expect(gapText(rows, 'a')).toEqual({ cents: 300, text: 'ahead of Bo' });
  expect(gapText(rows.slice(1), 'b')).toEqual({ cents: 0, text: 'level with Cy' });
  expect(gapText(rows.slice(0, 1), 'a')).toBeNull();
});

test('a level rivalry says so', () => {
  const r = { nights: 4, lastAt: at(2027, 1, 20).toISOString(), lastWinner: null, a: { userId: 'a', name: 'Ann', wins: 2 }, b: { userId: 'b', name: 'Bo', wins: 2 } } as GroupRivalry;
  expect(rivalryText(r)).toBe('Ann and Bo are level after 4 nights. They tied the last one in January.');
});

test("a night is called by its name, a player's title, or its weekday", () => {
  const post = { name: null, startedAt: at(2027, 2, 11).toISOString(), players: [] };
  expect(nightHeadline(post)).toBe('Thursday night');
  expect(nightHeadline({ ...post, players: [{ title: 'Quad nines' }] as never })).toBe('Quad nines');
  expect(nightHeadline({ ...post, name: 'Finals' })).toBe('Finals');
});

test('going public says old nights stay private and everyone is told', () => {
  expect(visibilityQuestion('public').text).toMatch(/Older nights stay private\. Everyone in the group is told/);
});
