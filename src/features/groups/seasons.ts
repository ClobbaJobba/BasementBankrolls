import type { BoardRow, GroupRivalry, Season, TimeSpan } from '../../api/groupPage';

export const ALL_TIME: TimeSpan = { from: null, to: null };
export const seasonSpan = (s: Season): TimeSpan => ({ from: s.startsAt, to: s.endsAt });

/** The season running now, if there is one. */
export function currentSeason(seasons: Season[], now: Date): Season | null {
  const t = now.getTime();
  return seasons.find((s) => Date.parse(s.startsAt) <= t && t < Date.parse(s.endsAt)) ?? null;
}

/** "2027-01-04" as that day where you are (not midnight in London, which is the day before in California). */
export function dayFrom(text: string): Date {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function dayText(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "Jan 4 – Mar 19", with the years when it isn't all this year. */
export function daysText(from: Date, to: Date, now: Date): string {
  const short = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (from.getFullYear() !== to.getFullYear()) return `${short(from)}, ${from.getFullYear()} – ${short(to)}, ${to.getFullYear()}`;
  return `${short(from)} – ${short(to)}${to.getFullYear() === now.getFullYear() ? '' : `, ${to.getFullYear()}`}`;
}

/** "Jan 4 – Mar 19 · on now · Ryan leads", "Sep 21 – Dec 11 · won by Jess", or "… · starts later". */
export function seasonLine(s: Season, now: Date): string {
  const t = now.getTime();
  const status =
    t < Date.parse(s.startsAt)
      ? ['not started']
      : t < Date.parse(s.endsAt)
        ? ['on now', ...(s.leader ? [`${s.leader} leads`] : [])]
        : [s.leader ? `won by ${s.leader}` : 'no results'];
  return [daysText(dayFrom(s.startsOn), dayFrom(s.endsOn), now), ...status].join(' · ');
}

/** "Winter 2027 · week 6" while it's on, or just its name. */
export function seasonWeek(s: Season, now: Date): string {
  const t = now.getTime() - Date.parse(s.startsAt);
  if (t < 0 || now.getTime() >= Date.parse(s.endsAt)) return s.name;
  return `${s.name} · week ${Math.floor(t / (7 * 24 * 3600 * 1000)) + 1}`;
}

/** 1st, 2nd, 3rd, 4th, 11th, 22nd... */
export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

export const nightsText = (n: number) => `${n} ${n === 1 ? 'night' : 'nights'}`;

/** How far you are behind the next player up, or ahead of the next one down when you lead. */
export function gapText(rows: BoardRow[], who: string): { cents: number; text: string } | null {
  const me = rows.find((r) => r.who === who);
  if (!me) return null;
  const above = rows.filter((r) => r.cents > me.cents).at(-1);
  if (above) return { cents: above.cents - me.cents, text: `behind ${above.name}` };
  const next = rows.find((r) => r.who !== who);
  if (!next) return null;
  return next.cents === me.cents ? { cents: 0, text: `level with ${next.name}` } : { cents: me.cents - next.cents, text: `ahead of ${next.name}` };
}

/** "Ryan finished ahead on 5 of their 6 nights. Manav took the last one in January." */
export function rivalryText(r: GroupRivalry): string {
  const month = new Date(r.lastAt).toLocaleDateString('en-US', { month: 'long' });
  const [lead, other] = r.a.wins >= r.b.wins ? [r.a, r.b] : [r.b, r.a];
  const first =
    lead.wins === other.wins
      ? `${r.a.name} and ${r.b.name} are level after ${nightsText(r.nights)}.`
      : `${lead.name} finished ahead on ${lead.wins} of their ${nightsText(r.nights)}.`;
  const last = r.lastWinner === r.a.userId ? r.a : r.lastWinner === r.b.userId ? r.b : null;
  return `${first} ${last ? `${last.name} took the last one in ${month}.` : `They tied the last one in ${month}.`}`;
}
