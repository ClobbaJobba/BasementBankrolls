import { hasTimes, logTimes } from '../logTimes';

const day = new Date(2026, 11, 13);

test('without times, a log is midday on the day played', () => {
  const t = logTimes(day, null);
  expect(t.startedAt).toBe(t.endedAt);
  expect(new Date(t.startedAt).getHours()).toBe(12);
  expect(hasTimes(t.startedAt, t.endedAt)).toBe(false);
});

test('with times, they land on the day played', () => {
  const t = logTimes(day, { start: new Date(2000, 0, 1, 20, 5), end: new Date(2000, 0, 1, 23, 30) });
  expect(new Date(t.startedAt)).toEqual(new Date(2026, 11, 13, 20, 5));
  expect(new Date(t.endedAt)).toEqual(new Date(2026, 11, 13, 23, 30));
  expect(hasTimes(t.startedAt, t.endedAt)).toBe(true);
});

test('an end time before the start runs past midnight', () => {
  const t = logTimes(day, { start: new Date(2000, 0, 1, 22, 0), end: new Date(2000, 0, 1, 1, 15) });
  expect(new Date(t.endedAt)).toEqual(new Date(2026, 11, 14, 1, 15));
});
