import type { BuyIn, PokerEdit, SessionPlayer } from '../../api/types';
import { isUnconfirmed } from './bank';

export type PokerActivityKind = 'buy_in' | 'rebuy' | 'cash_out' | 'buy_in_removed' | 'cash_out_changed' | 'ended_with_difference' | 'bank_changed' | 'host_changed';

/** One line of a poker session's activity log. */
export interface PokerActivity {
  /** Stable key for lists: the buy-in's id, or the seat's id for a cash-out. */
  key: string;
  kind: PokerActivityKind;
  /** Whose number it is, or null for the whole table (ended with a difference, a new bank or host). */
  player: SessionPlayer | null;
  /**
   * The amount. For a changed cash-out, what it became; for ended with a difference,
   * cash-outs minus buy-ins.
   */
  amountCents: number;
  /** For the bank or host changing hands, who took over and from whom. There's no amount. */
  handover?: { userId: string | null; to: string; from: string | null };
  /** What a changed cash-out was before. */
  oldCents?: number;
  /** When it happened (ISO time), or null for a cash-out from before times were kept. */
  at: string | null;
  /** Still waiting for the host's approval. */
  pending: boolean;
  /** Waiting because it was paid by app and the money hasn't been checked. */
  unconfirmed?: boolean;
  /** Set when it was undone, or declined before it was approved. It no longer counts. */
  undone?: { by: string; declined: boolean };
  /** Who approved it, or who made a correction. Null when it isn't known. */
  by: string | null;
}

/**
 * Every buy-in, rebuy and cash-out in a session, newest first. A player's first buy-in is
 * their buy-in and every later one a rebuy. One that was undone keeps its place, with who undid
 * it. Corrections get their own lines: a changed cash-out (whose own line shows what stands now, at its original time),
 * and ending with a difference (and a buy-in removed before undone ones kept their line). Cash-outs without a time (entered before times were kept)
 * go last.
 */
export function pokerActivity(players: SessionPlayer[], buyIns: BuyIn[], edits: PokerEdit[] = []): PokerActivity[] {
  const byId = new Map(players.map((p) => [p.id, p]));
  const events: PokerActivity[] = [];

  const seen = new Set<string>();
  const undoneBuyIns = edits.filter((e) => e.kind === 'buy_in_removed' && e.entered_at);
  const inOrder = [...buyIns.map((b) => ({ at: b.created_at, b })), ...undoneBuyIns.map((u) => ({ at: u.entered_at!, u }))].sort((x, y) => time(x.at) - time(y.at));
  for (const entry of inOrder) {
    if ('u' in entry) {
      const player = byId.get(entry.u.player_id ?? '');
      // It doesn't count, so the next one can still be their first.
      if (player) events.push(undoneLine(entry.u, player, seen.has(player.id) ? 'rebuy' : 'buy_in'));
      continue;
    }
    const { b } = entry;
    const player = byId.get(b.player_id);
    if (!player) continue;
    events.push({
      key: b.id,
      kind: seen.has(player.id) ? 'rebuy' : 'buy_in',
      player,
      amountCents: b.amount_cents,
      at: b.created_at,
      pending: !b.approved,
      ...(isUnconfirmed(b) ? { unconfirmed: true } : {}),
      by: b.approver?.display_name ?? null,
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
      by: p.approver?.display_name ?? null,
    });
  }

  for (const e of edits) {
    if (undoneBuyIns.includes(e)) continue;
    if (e.kind === 'cash_out_undone') {
      const player = byId.get(e.player_id ?? '');
      if (player) events.push(undoneLine(e, player, 'cash_out'));
      continue;
    }
    events.push({
      key: `edit-${e.id}`,
      kind: e.kind as PokerActivityKind,
      player: (e.player_id && byId.get(e.player_id)) || null,
      amountCents: (e.kind === 'buy_in_removed' ? e.old_cents : e.new_cents) ?? 0,
      ...(e.kind === 'bank_changed' || e.kind === 'host_changed' ? { handover: { userId: e.to_user, to: e.to_name ?? 'Someone', from: e.from_name } } : {}),
      ...(e.kind === 'cash_out_changed' ? { oldCents: e.old_cents ?? 0 } : {}),
      at: e.created_at,
      pending: false,
      by: e.edited_by_name,
    });
  }

  // Newest first; for the same instant, a cash-out after the buy-ins it follows.
  const rank = (e: PokerActivity) => (e.kind === 'buy_in' || e.kind === 'rebuy' ? 0 : e.kind === 'cash_out' ? 1 : 2);
  return events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => {
      if (a.e.at === null || b.e.at === null) return (a.e.at === null ? 1 : 0) - (b.e.at === null ? 1 : 0) || a.i - b.i;
      return time(b.e.at) - time(a.e.at) || rank(b.e) - rank(a.e) || b.i - a.i;
    })
    .map(({ e }) => e);
}

function undoneLine(e: PokerEdit, player: SessionPlayer, kind: PokerActivityKind): PokerActivity {
  return {
    key: `edit-${e.id}`,
    kind,
    player,
    amountCents: e.old_cents ?? 0,
    at: e.entered_at,
    pending: false,
    by: e.approved_by_name,
    undone: { by: e.edited_by_name, declined: !e.was_approved && e.edited_by !== player.user_id },
  };
}

/** What happened, to go after a name: "bought in", "rebought", "cashed out". */
export function activityVerb(kind: PokerActivityKind): string {
  switch (kind) {
    case 'buy_in':
      return 'bought in';
    case 'rebuy':
      return 'rebought';
    case 'cash_out':
      return 'cashed out';
    case 'buy_in_removed':
      return 'had a buy-in removed';
    case 'cash_out_changed':
      return 'had a cash-out changed';
    case 'ended_with_difference':
      return 'ended the session';
    case 'bank_changed':
      return 'became the bank';
    case 'host_changed':
      return 'became the host';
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
