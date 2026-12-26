import type { Debt, DebtMethod } from '../../api/debts';

/** Everything one person owes another in one group, over every night: their running tab. */
export interface Tab {
  key: string;
  groupId: string;
  groupName: string;
  currency: string;
  debtorKey: string;
  debtorId: string | null;
  debtorName: string;
  /** Only people with an account see reminders in the app. */
  debtorHasAccount: boolean;
  creditorKey: string;
  creditorUser: string | null;
  creditorName: string;
  mine: boolean;
  canClose: boolean;
  /** What's left to pay. */
  leftCents: number;
  /** The part of it that's owed to the host's bank, which is what uses up credit. */
  bankLeftCents: number;
  /** Payments waiting for a yes. */
  pendingCents: number;
  /** When the oldest unpaid night ended. */
  since: string | null;
  remindedAt: string | null;
  /** One of the debts, to pay, remind or forgive the tab by. */
  debtId: string;
  /** Oldest night first, paid ones too. */
  nights: Debt[];
}

export interface TabPayment {
  batch: string;
  cents: number;
  method: DebtMethod;
  confirmed: boolean;
  at: string;
}

const sum = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0);

/** Debts grouped into tabs, the biggest first. */
export function groupTabs(debts: readonly Debt[]): Tab[] {
  const byTab = new Map<string, Debt[]>();
  for (const d of debts) {
    const key = `${d.groupId}|${d.debtorKey}|${d.creditorKey}`;
    byTab.set(key, [...(byTab.get(key) ?? []), d]);
  }
  return [...byTab].map(([key, list]) => {
    const nights = [...list].sort((a, b) => a.endedAt.localeCompare(b.endedAt));
    const open = nights.filter((d) => d.leftCents > 0);
    const any = nights[nights.length - 1];
    return {
      key,
      groupId: any.groupId,
      groupName: any.groupName,
      currency: any.currency,
      debtorKey: any.debtorKey,
      debtorId: any.debtorUser ?? any.debtorGuest,
      debtorName: any.debtorName,
      debtorHasAccount: any.debtorUser !== null,
      creditorKey: any.creditorKey,
      creditorUser: any.creditorUser,
      creditorName: any.creditorName,
      mine: any.mine,
      canClose: nights.some((d) => d.canClose),
      leftCents: sum(open, (d) => d.leftCents),
      bankLeftCents: sum(open.filter((d) => d.kind === 'bank'), (d) => d.leftCents),
      pendingCents: sum(nights, (d) => sum(d.payments.filter((p) => !p.confirmed), (p) => p.cents)),
      since: open[0]?.endedAt ?? null,
      remindedAt: nights.reduce<string | null>((at, d) => (d.remindedAt && (!at || d.remindedAt > at) ? d.remindedAt : at), null),
      debtId: (open.find((d) => d.canClose || d.mine) ?? any).id,
      nights,
    };
  }).sort((a, b) => b.leftCents - a.leftCents || a.debtorName.localeCompare(b.debtorName));
}

/** A tab's payments, newest first, each one whole even when it covered several nights. */
export function tabPayments(tab: Tab): TabPayment[] {
  const byBatch = new Map<string, TabPayment>();
  for (const p of tab.nights.flatMap((d) => d.payments)) {
    const seen = byBatch.get(p.batch);
    byBatch.set(p.batch, { ...p, cents: p.cents + (seen?.cents ?? 0), confirmed: p.confirmed && (seen?.confirmed ?? true) });
  }
  return [...byBatch.values()].sort((a, b) => b.at.localeCompare(a.at));
}

/** Where one night's debt stands: paid, waiting for a yes to a payment that covers it, or still open. */
export function debtStatus(debt: Pick<Debt, 'leftCents' | 'payments'>): 'paid' | 'waiting' | 'open' {
  if (debt.leftCents === 0) return 'paid';
  return sum(debt.payments.filter((p) => !p.confirmed), (p) => p.cents) >= debt.leftCents ? 'waiting' : 'open';
}

export function methodLabel(m: DebtMethod): string {
  return m === 'cash' ? 'Cash' : m === 'app' ? 'Payment app' : m === 'payout' ? 'Taken off a payout' : 'Forgiven';
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * Why a debt of yours is on your Games tab right now, or null when it isn't: the person you
 * owe sent a reminder, or it's been a day, then three. Not once you've said it's all paid.
 */
export function reminderFor(tab: Tab, now: Date): string | null {
  if (!tab.mine || !tab.since || tab.pendingCents >= tab.leftCents) return null;
  if (tab.remindedAt && now.getTime() - new Date(tab.remindedAt).getTime() < DAY) return `${tab.creditorName} sent a reminder`;
  const days = Math.floor((now.getTime() - new Date(tab.since).getTime()) / DAY);
  return days >= 3 ? `Unpaid for ${days} days` : days >= 1 ? `Unpaid since ${shortDate(tab.since)}` : null;
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** Debt error codes, in words. */
export function debtErrorText(code: string): string {
  switch (code) {
    case 'invalid_amount':
      return "That's more than what's left to pay.";
    case 'not_allowed':
      return 'Only the person who is owed, or the host of that night, can do that.';
    case 'not_found':
      return 'That has already changed. Pull back to this page to see the latest.';
    default:
      return 'Check your connection and try again.';
  }
}
