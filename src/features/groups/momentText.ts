import type { ComebackMoment, HotMoment, RivalryMoment } from '../../api/groupPage';
import { formatMoney } from '../../lib/money';
import { ordinal } from '../../lib/ordinal';
import { nightsText } from './seasons';

/** "January", or "January 2026" when it isn't this year. */
function monthOf(iso: string, now: Date): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

/** "Ryan finished ahead on 5 of their 6 nights. Manav's one win was in January." */
export function rivalryText(r: RivalryMoment, now: Date): string {
  const [lead, other] = r.a.wins >= r.b.wins ? [r.a, r.b] : [r.b, r.a];
  const first =
    lead.wins === other.wins
      ? `${r.a.name} and ${r.b.name} are level after ${nightsText(r.nights)}.`
      : `${lead.name} finished ahead on ${lead.wins === r.nights ? `all ${nightsText(r.nights)} they shared` : `${lead.wins} of their ${nightsText(r.nights)}`}.`;
  const only = other.wins === 1 && lead.wins > 1 ? r.results.find((n) => n.winner === other.userId) : undefined;
  if (only) return `${first} ${other.name}'s one win was in ${monthOf(only.at, now)}.`;
  const last = r.results.at(-1)?.winner;
  const winner = last === r.a.userId ? r.a : last === r.b.userId ? r.b : null;
  const month = monthOf(r.lastAt, now);
  return `${first} ${winner ? `${winner.name} took the last one in ${month}.` : `They tied the last one in ${month}.`}`;
}

/** "Down $62.00 in January. Now up $96.50 and 2nd in the season." */
export function comebackText(m: ComebackMoment, currency: string, now: Date): string {
  const place = m.place === null ? '' : m.inSpan ? ` and ${ordinal(m.place)} in the season` : ` and ${ordinal(m.place)} of all time here`;
  return `Down ${formatMoney(-m.lowCents, currency)} in ${monthOf(m.lowAt, now)}. Now up ${formatMoney(m.nowCents, currency)}${place}.`;
}

/** "Finished up 4 nights running, with $92.00 on Thursday." The best night, by weekday within the last week. */
export function hotText(m: HotMoment, currency: string, now: Date): string {
  const best = m.nights.reduce((b, n) => (n.cents > b.cents ? n : b));
  const at = new Date(best.at);
  const recent = now.getTime() - at.getTime() < 6 * 24 * 3600 * 1000;
  const when = at.toLocaleDateString('en-US', recent ? { weekday: 'long' } : { month: 'short', day: 'numeric' });
  return `Finished up ${m.wins} nights running, with ${formatMoney(best.cents, currency)} on ${when}.`;
}
