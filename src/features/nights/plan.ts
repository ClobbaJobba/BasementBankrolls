import type { GameNight } from '../../api/nights';

/** The part of a scheduled game that isn't its setup: when, where, how many seats and a note. */
export interface NightPlan {
  startsAt: Date;
  place: string;
  address: string;
  /** Null means no limit. */
  seats: number | null;
  note: string;
}

/** The next 8 PM that's at least an hour away. */
export function defaultNightTime(now: Date): Date {
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 20, 0, 0, 0);
  if (at.getTime() - now.getTime() < 3_600_000) at.setDate(at.getDate() + 1);
  return at;
}

export function newPlan(now: Date): NightPlan {
  return { startsAt: defaultNightTime(now), place: '', address: '', seats: null, note: '' };
}

export function planOf(night: GameNight): NightPlan {
  return { startsAt: new Date(night.startsAt), place: night.place ?? '', address: night.address ?? '', seats: night.seats, note: night.note ?? '' };
}

/** The plan as a route parameter, for the setup page. `nightId` when it's changing a night instead of making one. */
export function planParam(plan: NightPlan, nightId?: string): string {
  return encodeURIComponent(JSON.stringify({ ...plan, nightId }));
}

/** Reads planParam back (the router has already decoded it), or null when there's no plan. */
export function readPlan(param: string | undefined): (NightPlan & { nightId?: string }) | null {
  if (!param) return null;
  const plan = JSON.parse(param) as Omit<NightPlan, 'startsAt'> & { startsAt: string; nightId?: string };
  return { ...plan, startsAt: new Date(plan.startsAt) };
}

export const MIN_SEATS = 2;
export const MAX_SEATS = 50;
/** Where + lands from "No limit": a usual table. */
const FIRST_SEATS = 6;

/** One tap of + or − on Seats. Under the least is no limit again. Undefined when there's nowhere to go. */
export function stepSeats(seats: number | null, by: 1 | -1): number | null | undefined {
  if (seats === null) return by === 1 ? FIRST_SEATS : undefined;
  const next = seats + by;
  if (next < MIN_SEATS) return null;
  return next > MAX_SEATS ? undefined : next;
}
