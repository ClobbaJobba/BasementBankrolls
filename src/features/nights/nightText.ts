import { OFFENSIVE_TEXT } from '../../lib/offensive';
import type { GameNight, NightPerson } from '../../api/nights';
import { getGame } from '../../games/registry';

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** "8:00 PM". */
export function nightTime(startsAt: string): string {
  return new Date(startsAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** "Fri Dec 18". */
export function nightDate(startsAt: string): string {
  const d = new Date(startsAt);
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-US', o);
  return `${part({ weekday: 'short' })} ${part({ month: 'short', day: 'numeric' })}`;
}

export function isToday(startsAt: string, now: Date): boolean {
  return sameDay(new Date(startsAt), now);
}

/** "Tonight", "Today" (before 5 PM), "Tomorrow", or the date. */
export function nightDay(startsAt: string, now: Date): string {
  const d = new Date(startsAt);
  if (sameDay(d, now)) return d.getHours() >= 17 ? 'Tonight' : 'Today';
  if (sameDay(d, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))) return 'Tomorrow';
  return nightDate(startsAt);
}

type Seats = Pick<GameNight, 'seats' | 'inCount'>;

/** How many people have a seat: everyone who's in, up to the limit. */
export function seatedCount(n: Seats): number {
  return n.seats === null ? n.inCount : Math.min(n.inCount, n.seats);
}

/** "5 of 6 in", or "5 in" with no limit. */
export function seatsText(n: Seats): string {
  return n.seats === null ? `${n.inCount} in` : `${seatedCount(n)} of ${n.seats} in`;
}

export function waitlistCount(n: Seats): number {
  return n.inCount - seatedCount(n);
}

/** "1 seat left", "Full, so In joins the waitlist", or null with no limit. */
export function seatsLeftText(n: Seats): string | null {
  if (n.seats === null) return null;
  const left = n.seats - seatedCount(n);
  return left === 0 ? 'Full, so In joins the waitlist' : `${left} ${left === 1 ? 'seat' : 'seats'} left`;
}

/** Your own answer in words: "In", "Waitlist, number 2", "Maybe", "Out" or "Not answered". */
export function myAnswerText(n: Pick<GameNight, 'myAnswer' | 'myPlace' | 'seats'>): string {
  if (n.myAnswer === 'in') {
    return n.seats !== null && n.myPlace !== null && n.myPlace > n.seats ? `Waitlist, number ${n.myPlace - n.seats}` : 'In';
  }
  return n.myAnswer === 'maybe' ? 'Maybe' : n.myAnswer === 'out' ? 'Out' : 'Not answered';
}

/** The badge beside a name on the night's page. */
export function personBadge(p: Pick<NightPerson, 'answer' | 'place' | 'seated'>, seats: number | null): { title: string; tone: 'live' | 'gold' | 'muted' } {
  if (p.answer === 'in') {
    return p.seated || seats === null || p.place === null ? { title: 'In', tone: 'live' } : { title: `Waitlist ${p.place - seats}`, tone: 'gold' };
  }
  return { title: p.answer === 'maybe' ? 'Maybe' : p.answer === 'out' ? 'Out' : 'No answer', tone: p.answer === 'maybe' ? 'gold' : 'muted' };
}

/** What's being played: "$20 Friday · NLH $0.10/$0.20", or just the game when there's no preset or stakes. */
export function setupText(n: Pick<GameNight, 'gameKind' | 'settings' | 'presetName' | 'currency'>): string {
  const game = getGame(n.gameKind);
  return [n.presetName ?? game.label, game.describeSettings?.(n.settings, n.currency)].filter(Boolean).join(' · ');
}

/** "hosted by you" / "hosted by Sam", or nothing if the host's account is gone. */
export function hostedBy(n: Pick<GameNight, 'hostId' | 'hostName'>, myId: string | undefined): string | null {
  if (n.hostId && n.hostId === myId) return 'hosted by you';
  return n.hostName ? `hosted by ${n.hostName}` : null;
}

/** The text sent by Invite. It never has the address: that's for people with a seat. */
export function inviteText(n: Pick<GameNight, 'groupName' | 'startsAt' | 'place'>, inviteCode: string): string {
  const where = n.place ? ` at ${n.place}` : '';
  return `${n.groupName}, ${nightDate(n.startsAt)}, ${nightTime(n.startsAt)}${where}. Say if you're in on Basement Poker. New to the group? Join with the code ${inviteCode}.`;
}

/** Game night error codes, in words. */
export function nightErrorText(code: string): string {
  switch (code) {
    case 'night_in_past':
      return 'Pick a time that is still to come.';
    case 'invalid_seats':
      return 'Seats can be 2 to 50, or blank for no limit.';
    case 'text_too_long':
      return 'Keep the place to 60 characters, the address to 200 and the note to 300.';
    case 'night_closed':
      return 'This game has already started or been called off.';
    case 'not_allowed':
      return "You can't do that in this group. The host, owner or an admin can.";
    case 'already_in_live_session':
      return "You're already in a live session. Cash out there first.";
    case 'not_found':
    case 'invalid_settings':
      return 'That setup is no longer available. Pick another one.';
    case 'offensive_words':
      return OFFENSIVE_TEXT;
    default:
      return 'Check your connection and try again.';
  }
}
