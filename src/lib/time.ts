/** How long a session has been running, as hours:minutes (e.g. "1:07"). Never negative. */
export function formatElapsed(startedAt: Date, now: Date): string {
  const totalMinutes = Math.max(0, Math.floor((now.getTime() - startedAt.getTime()) / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}`;
}

export type DatePreset = 'month' | 'year' | 'all';
export interface DateWindow {
  from: Date | null;
  to: Date | null;
}

/**
 * The date range for a leaderboard filter, in the user's own time zone. "This month"
 * starts at midnight on the 1st where the user is, so a game at 11 PM on the 31st counts
 * in the month it was played. `to: null` means "up to now".
 */
export function dateWindow(preset: DatePreset, now: Date, timeZone: string): DateWindow {
  if (preset === 'all') return { from: null, to: null };
  const { year, month } = localParts(now, timeZone);
  const from = zonedMidnight(year, preset === 'month' ? month : 1, 1, timeZone);
  return { from, to: null };
}

function localParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

/** How far ahead of UTC the time zone is at that instant, in milliseconds. */
function offsetMs(date: Date, timeZone: string): number {
  const p = localParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** The instant of local midnight on the given date in the time zone (handles daylight saving). */
function zonedMidnight(year: number, month: number, day: number, timeZone: string): Date {
  const naive = Date.UTC(year, month - 1, day);
  let guess = naive - offsetMs(new Date(naive), timeZone);
  guess = naive - offsetMs(new Date(guess), timeZone);
  return new Date(guess);
}

/**
 * When a session ran, in the viewer's time zone: "Dec 13, 8:05 PM – 11:30 PM", or with both
 * dates if it went past midnight. A live session shows "Started Dec 13, 8:05 PM".
 */
export function formatSessionTimes(startedAt: string, endedAt: string | null, timeZone?: string): string {
  const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone });
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
  const start = new Date(startedAt);
  const startText = `${day.format(start)}, ${time.format(start)}`;
  if (!endedAt) return `Started ${startText}`;
  // A personal log saved without times has the same start and end: show just the date.
  if (endedAt === startedAt) return day.format(start);
  const end = new Date(endedAt);
  const sameDay = day.format(start) === day.format(end);
  return `${startText} – ${sameDay ? '' : `${day.format(end)}, `}${time.format(end)}`;
}

/** How long a finished session ran, like "3h 25m" or "45m". */
export function formatDuration(startedAt: string, endedAt: string): string {
  const total = Math.max(0, Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 60_000));
  const hours = Math.floor(total / 60);
  return hours > 0 ? `${hours}h ${total % 60}m` : `${total}m`;
}
