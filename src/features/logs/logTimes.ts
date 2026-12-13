/**
 * Turns the personal-log form's date (and optional start and end times) into the start and
 * end the database stores. Without times, both are midday on that day, which the app shows
 * as just the date. An end time earlier than the start means the game ran past midnight.
 */
export function logTimes(day: Date, times: { start: Date; end: Date } | null): { startedAt: string; endedAt: string } {
  if (!times) {
    const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12, 0, 0, 0);
    return { startedAt: noon.toISOString(), endedAt: noon.toISOString() };
  }
  const at = (t: Date, addDays = 0) =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate() + addDays, t.getHours(), t.getMinutes(), 0, 0);
  const start = at(times.start);
  let end = at(times.end);
  if (end < start) end = at(times.end, 1);
  return { startedAt: start.toISOString(), endedAt: end.toISOString() };
}

/** A log saved without times has the same start and end. */
export function hasTimes(startedAt: string, endedAt: string | null): boolean {
  return endedAt !== null && startedAt !== endedAt;
}
