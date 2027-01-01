import { supabase } from '../lib/supabase';
import { addKnownErrors, unwrap } from './rpc';

addKnownErrors(['invalid_amount', 'not_found', 'not_allowed', 'over_credit_limit']);

/** cash and app both just mean paid: the app doesn't ask how. */
export type DebtMethod = 'cash' | 'app' | 'payout' | 'forgiven';

/** A payment on one night's debt. One payment that covered several nights has the same batch on each. */
export interface DebtPayment {
  batch: string;
  cents: number;
  method: DebtMethod;
  /** False while it waits for the person who's owed to say yes. */
  confirmed: boolean;
  at: string;
}

/** What one player was left owing after one night. */
export interface Debt {
  id: string;
  groupId: string;
  groupName: string;
  currency: string;
  sessionId: string;
  sessionTitle: string;
  endedAt: string;
  /** Owed to the host's bank, or to another player from a settle-up game. */
  kind: 'bank' | 'settle';
  /** The same for one person on every night. */
  debtorKey: string;
  debtorUser: string | null;
  debtorGuest: string | null;
  debtorName: string;
  creditorKey: string;
  creditorUser: string | null;
  creditorName: string;
  amountCents: number;
  /** What's left after the payments that count. */
  leftCents: number;
  remindedAt: string | null;
  /** You're the one who owes it. */
  mine: boolean;
  /** You can say it's paid: you're owed it, or you hosted that night. */
  canClose: boolean;
  payments: DebtPayment[];
}

/** Every debt you're part of, newest night first, paid ones too. Pass a group for just that one. */
export async function listDebts(groupId?: string): Promise<Debt[]> {
  const rows = unwrap(await supabase.rpc('list_debts', groupId ? { p_group: groupId } : {}));
  return rows.map((r) => ({
    id: r.id,
    groupId: r.group_id,
    groupName: r.group_name,
    currency: r.currency,
    sessionId: r.session_id,
    sessionTitle: r.session_title,
    endedAt: r.ended_at,
    kind: r.kind as Debt['kind'],
    debtorKey: r.debtor_key,
    debtorUser: r.debtor_user,
    debtorGuest: r.debtor_guest,
    debtorName: r.debtor_name,
    creditorKey: r.creditor_key,
    creditorUser: r.creditor_user,
    creditorName: r.creditor_name,
    amountCents: r.amount_cents,
    leftCents: r.left_cents,
    remindedAt: r.reminded_at,
    mine: r.mine,
    canClose: r.can_close,
    payments: r.payments as unknown as DebtPayment[],
  }));
}

/**
 * A payment on the tab this debt is part of, taken off the oldest night first. Your own waits
 * for a yes from the person you owe; one you record for someone else counts straight away.
 */
export async function payDebt(debtId: string, cents: number, how: 'paid' | 'forgiven'): Promise<void> {
  unwrap(await supabase.rpc('pay_debt', { p_debt: debtId, p_amount_cents: cents, p_method: how === 'paid' ? 'app' : how }));
}

/** Says yes to a payment, or takes it away. */
export async function answerDebtPayment(batch: string, yes: boolean): Promise<void> {
  unwrap(await supabase.rpc('answer_debt_payment', { p_batch: batch, p_yes: yes }));
}

/** Puts this tab at the top of the other person's app. */
export async function remindDebt(debtId: string): Promise<void> {
  unwrap(await supabase.rpc('remind_debt', { p_debt: debtId }));
}

/** Someone in a group: a member's user id, or a guest's id. */
export type PersonRef = { userId: string } | { guestId: string };

/** The most each person may owe you in a group, by user or guest id. Anyone missing has no credit. */
export async function listMyCreditLimits(groupId: string, myId: string): Promise<Record<string, number>> {
  const rows = unwrap(await supabase.from('credit_limits').select('user_id, guest_id, limit_cents').eq('group_id', groupId).eq('host_id', myId));
  return Object.fromEntries(rows.map((r) => [r.user_id ?? r.guest_id ?? '', r.limit_cents]));
}

/** Sets the most someone may owe you. 0 is no credit. */
export async function setCreditLimit(groupId: string, person: PersonRef, cents: number): Promise<void> {
  unwrap(
    await supabase.rpc('set_credit_limit', {
      p_group: groupId,
      p_limit_cents: cents,
      ...('userId' in person ? { p_user: person.userId } : { p_guest: person.guestId }),
    }),
  );
}
