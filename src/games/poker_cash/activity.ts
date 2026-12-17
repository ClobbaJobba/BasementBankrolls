import type { BuyIn, SessionPlayer } from '../../api/types';

export type PokerActivityKind = 'buy_in' | 'rebuy' | 'cash_out';

/** One line of a poker session's activity log. */
export interface PokerActivity {
  /** Stable key for lists: the buy-in's id, or the seat's id for a cash-out. */
  key: string;
  kind: PokerActivityKind;
  player: SessionPlayer;
  amountCents: number;
  /** When it happened (ISO time), or null for a cash-out from before times were kept. */
  at: string | null;
  /** Still waiting for the host's approval. */
  pending: boolean;
}

/**
 * Every buy-in, rebuy and cash-out in a session, newest first. A player's first buy-in is
 * their buy-in and every later one a rebuy. Only what stands now is listed: an undone
 * buy-in is gone, and a changed cash-out shows its current amount at its original time.
 * Cash-outs without a time (entered before times were kept) go last.
 */
export function pokerActivity(players: SessionPlayer[], buyIns: BuyIn[]): PokerActivity[] {
  const byId = new Map(players.map((p) => [p.id, p]));
  const events: PokerActivity[] = [];

  const seen = new Set<string>();
  const inOrder = [...buyIns].sort((a, b) => time(a.created_at) - time(b.created_at));
  for (const b of inOrder) {
    const player = byId.get(b.player_id);
    if (!player) continue;
    events.push({
      key: b.id,
      kind: seen.has(player.id) ? 'rebuy' : 'buy_in',
      player,
      amountCents: b.amount_cents,
      at: b.created_at,
      pending: !b.approved,
    });
    seen.add(player.id);
  }

  for (const p of players) {
    if (p.cash_out_cents === null) continue;
    events.push({
      key: `out-${p.id}`,
      kind: 'cash_out',
      player: p,
      amountCents: p.cash_out_cents,
      at: p.cash_out_at ?? null,
      pending: !p.cash_out_approved,
    });
  }

  // Newest first; for the same instant, a cash-out after the buy-ins it follows.
  const rank = (e: PokerActivity) => (e.kind === 'cash_out' ? 1 : 0);
  return events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => {
      if (a.e.at === null || b.e.at === null) return (a.e.at === null ? 1 : 0) - (b.e.at === null ? 1 : 0) || a.i - b.i;
      return time(b.e.at) - time(a.e.at) || rank(b.e) - rank(a.e) || b.i - a.i;
    })
    .map(({ e }) => e);
}

/** "bought in", "rebought" or "cashed out". */
export function activityVerb(kind: PokerActivityKind): string {
  switch (kind) {
    case 'buy_in':
      return 'bought in';
    case 'rebuy':
      return 'rebought';
    case 'cash_out':
      return 'cashed out';
  }
}

/**
 * The time on an activity line, in the viewer's time zone: "9:42 PM", or "Dec 13, 12:15 AM"
 * when the session has run past the day it started on.
 */
export function activityTime(at: string, sessionStartedAt: string, timeZone?: string): string {
  const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone });
  const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
  const when = new Date(at);
  const start = new Date(sessionStartedAt);
  const sameDay = Number.isNaN(start.getTime()) || day.format(when) === day.format(start);
  return sameDay ? clock.format(when) : `${day.format(when)}, ${clock.format(when)}`;
}

function time(iso: string): number {
  return new Date(iso).getTime();
}
