import { router, type Href } from "expo-router";
import { useState, type ComponentProps } from "react";
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { toApiError } from "../../api/rpc";
import type { BuyIn, MemberView, SessionPlayer } from "../../api/types";
import { PaySheet, type OtherWay } from "../../features/pay/PaySheet";
import { formatMoney } from "../../lib/money";
import { ordinal } from "../../lib/ordinal";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { SectionTitle } from "../../ui/Card";
import { promptMoney } from "../../ui/promptMoney";
import { ProfileLink } from "../../ui/ProfileLink";
import { ScoreBoard, type ScoreBoardRow } from "../../ui/ScoreBoard";
import { Pill } from "../../ui/Pill";
import { SegmentedTabs } from "../../ui/SegmentedTabs";
import { SettingRows, type SettingRow } from "../../ui/SettingRows";
import { colors, radius, space } from "../../ui/theme";
import type { SessionView } from "../types";
import {
  addBuyIn,
  answerBankChange,
  approveBuyIns,
  approveCashOut,
  cancelBankChange,
  changeBank,
  confirmBuyIns,
  removeBuyIn,
  undoCashOut,
  setBuyInPaidBy,
  setCashOut,
  setCashOutPaid,
  setCashOuts,
  setSessionPayments,
  takeFromPayout,
} from "./api";
import { ActivityLog } from "./ActivityLog";
import { activityTime, type PokerActivity } from "./activity";
import { availableNow, bankNow, cashOutWithDebt, creditLeft, isUnconfirmed, lastPaidBy, owedOn, paidByLabel, paidByOf, richestWay, viaLabel, type MoneyWay, type PaidBy } from "./bank";
import { bankHolding, isWaiting } from "./bankChange";
import { BankCard } from "./BankCard";
import { BankChangeCard } from "./BankChangeCard";
import { ChangeBankSheet, type BankCandidate } from "./ChangeBankSheet";
import { addCounts, chipLedger, chipsOf, countsOf, describeCounts, standardCounts, type ChipCounts } from "./chips";
import { ChipLedgerCard } from "./ChipLedgerCard";
import { useChipCount } from "./ChipCountSheet";
import { closeChanges, readyToEnd } from "./closeTable";
import { CloseTableSheet } from "./CloseTableSheet";
import { pokerData, type PlayerTab } from "./data";
import { PaymentsSheet } from "./PaymentsSheet";
import { acceptedPayments, buyInLimit, describePokerSettings, type PokerSettings } from "./settings";
import { pendingApprovals, summarizePoker, unaccountedFor, type PendingApproval, type PokerPlayerLine, type PokerSummary } from "./summary";

type PanelTab = "table" | "pot" | "activity" | "host";
const PLAYER_TABS: readonly PanelTab[] = ["table", "pot", "activity"];
/** Whoever runs a live session (host or co-host) gets one more tab, for everything only they can do. */
const HOST_TABS: readonly PanelTab[] = [...PLAYER_TABS, "host"];

/** "1 buy-in", "3 buy-ins". */
function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** The Pot tab's money facts beyond in/out, for a session with no chips. */
export function potExtras(summary: PokerSummary, buyIns: BuyIn[], money: (cents: number) => string): ScoreBoardRow[] {
  const rows: ScoreBoardRow[] = [];
  const biggest = summary.lines.reduce<PokerPlayerLine | null>((best, l) => (l.buyInTotal > (best?.buyInTotal ?? 0) ? l : best), null);
  if (biggest) rows.push({ label: "Biggest buy-in", value: `${biggest.player.display_name} · ${money(biggest.buyInTotal)}` });
  const buying = summary.lines.filter((l) => l.buyInTotal > 0).length;
  if (buying > 0) rows.push({ label: "Average buy-in", value: money(Math.round(summary.pot / buying)) });
  const unapproved = buyIns.filter((b) => !b.approved).length + summary.lines.filter((l) => l.cashOut !== null && !l.approved).length;
  if (unapproved > 0) rows.push({ label: "Waiting to approve", value: String(unapproved), tone: "gold" });
  return rows;
}

/** What the pay sheet is open for: a player's buy-in, or a payout. */
type PayRequest = Omit<ComponentProps<typeof PaySheet>, "onClose">;

interface MenuItem {
  label: string;
  run(): void;
  destructive?: boolean;
}

/** The line about what a player owes on buy-ins, for them and whoever runs the table, or null. */
export function debtLine(line: PokerPlayerLine, money: (cents: number) => string, tab?: PlayerTab, ended = false): string | null {
  const owed = owedOn(line.buyIns);
  if (owed === 0 && !tab?.taken) return null;
  if (line.cashOut === null) return `Owes ${money(owed)}`;
  const { pay, stillOwes } = cashOutWithDebt(line.cashOut, owed);
  // After the night it's on their tab, where payments count, so this only says how it ended.
  if (stillOwes > 0) return ended ? `Left owing ${money(stillOwes)}` : `Still owes ${money(stillOwes)}`;
  const taken = Math.min(tab?.taken ?? 0, pay);
  if (taken > 0) return `${money(owed + taken)} went to what they owed, so gets ${money(pay - taken)}`;
  return pay > 0 ? `Owed ${money(owed)}, so gets ${money(pay)}` : `Owed ${money(owed)}, all square`;
}

/** The cash-out prompt's message: what's left in the pot for this player to claim. */
export function potMessage(unaccounted: number, money: (cents: number) => string): string {
  if (unaccounted < 0) {
    return `The cash-outs are already ${money(-unaccounted)} more than the pot.`;
  }
  return `${money(unaccounted)} still unaccounted for in the pot.`;
}

/** Why the table is short on numbers, for a member who only sees part of them. */
export function hiddenNote(numbers: MemberView, live: boolean): string {
  if (numbers === "own") return "This group keeps everyone's numbers private, so you only see your own.";
  return live
    ? "This group keeps everyone's amounts private. Places show once the game ends."
    : "This group keeps everyone's amounts private, so you see where they finished and your own numbers.";
}

export function PokerPanel(view: SessionView) {
  const { players, gameData, currency, me, isOwner, session, refresh } = view;
  const { buyIns, edits, appPayouts, tabs, bankChange } = pokerData(gameData);
  const summary = summarizePoker(players, buyIns);
  const live = session.status === "live";
  // A discreet group can keep the others' numbers from you: then nothing here adds up the table.
  const numbers = view.numbers ?? "full";
  const full = numbers === "full";
  const places = view.places ?? {};
  const settings = (session.settings ?? {}) as PokerSettings;
  const money = (c: number, sign = false) => formatMoney(c, currency, { sign });
  const chips = chipsOf(settings);
  const accepted = acceptedPayments(settings);
  // What money can actually change hands in: what's accepted, or either when only credit is.
  const inMoney = accepted.filter((p) => p !== "owed");
  const payable: readonly MoneyWay[] = inMoney.length > 0 ? inMoney : ["cash", "app"];
  const chipCount = useChipCount();
  // Co-hosts run the table too; only their own numbers wait for the host.
  const isCohost = !!view.isCohost && live;
  const runs = isOwner || isCohost;
  const hosting = runs && live;
  // With a bank, each buy-in is marked cash, app or owed. Settling up after has no box to track.
  const hasBank = session.money_mode === "bank";
  // A host who isn't playing has nothing on the table to look at first, so they start on Host.
  const [picked, setTab] = useState<PanelTab>(hosting && !me ? "host" : "table");
  // The Host tab goes away when the session ends or is handed over.
  const tab = !full || (picked === "host" && !hosting) ? "table" : picked;
  const [approving, setApproving] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [paymentsOpen, setPaymentsOpen] = useState(false);
  const [paying, setPaying] = useState<PayRequest | null>(null);
  const [changingBank, setChangingBank] = useState(false);
  const myId = view.myUserId ?? me?.user_id ?? null;
  // The money goes to and from the bank: the host, unless they picked somebody else.
  const bankId = session.bank_id ?? session.owner_id;
  const isBank = session.bank_id ? session.bank_id === myId : isOwner;
  const bankName = view.bankName ?? (session.bank_id ? "the bank" : (view.hostName ?? "the host"));
  const theBank = view.bankName ?? (session.bank_id ? "The bank" : (view.hostName ?? "The host"));
  const isBankSeat = (p: SessionPlayer) => (session.bank_id ? p.user_id === session.bank_id : isOwner && p.id === me?.id);
  // Chips by colour: what went in with counted buy-ins against what came out.
  const ledger = chips.length > 0 ? chipLedger(chips, buyIns, players) : null;

  /**
   * Asks for an amount: a count of each chip colour when the game has chips (starting
   * from `initial`), otherwise the typed-amount prompt. Gives the cents and, when chips
   * were counted, the counts; null if cancelled.
   */
  async function askAmount(
    title: string,
    opts: { message?: string; typed?: number; initial?: ChipCounts; confirm: string; allowZero?: boolean; available?: ChipCounts },
  ): Promise<{ cents: number; counts: ChipCounts | null } | null> {
    if (chips.length > 0) {
      const r = await chipCount.count({
        title,
        message: opts.message,
        chips,
        initial: opts.initial,
        confirmLabel: (total) => `${opts.confirm} ${total}`,
        currency,
        allowZero: opts.allowZero,
        available: opts.available,
      });
      if (r === null) return null;
      if (r.kind === "cents") return { cents: r.cents, counts: r.counts };
    }
    const cents = await promptMoney(title, opts.message, opts.typed);
    return cents === null ? null : { cents, counts: null };
  }

  /** Asks how a buy-in is being paid, with the player's last choice first. Null if cancelled. */
  function askPaidBy(title: string, choices: readonly PaidBy[], last: PaidBy | null = null, message?: string): Promise<PaidBy | null> {
    const ordered = [...choices].sort((a, b) => Number(b === last) - Number(a === last));
    return new Promise((resolve) =>
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          message,
          options: [...ordered.map((p) => (p === last ? `${paidByLabel(p)} (same as last time)` : paidByLabel(p))), "Cancel"],
          cancelButtonIndex: ordered.length,
        },
        (index) => resolve(ordered[index] ?? null),
      ),
    );
  }

  /** Runs an action and reloads; gives what went wrong, in words, or null. */
  async function attempt(action: () => Promise<unknown>): Promise<string | null> {
    try {
      await action();
      await refresh();
      return null;
    } catch (e) {
      return messageFor(toApiError(e).code);
    }
  }

  /** The same, but says why itself; returns false if it failed. */
  async function act(action: () => Promise<unknown>): Promise<boolean> {
    const wrong = await attempt(action);
    if (wrong !== null) Alert.alert("Couldn't save that", wrong);
    return wrong === null;
  }

  /** Says the money for a buy-in never came, after asking. It still counts, and they owe it. Resolves true once saved. */
  function didntArrive(player: SessionPlayer, unpaid: BuyIn[]): Promise<boolean> {
    const cents = unpaid.reduce((sum, b) => sum + b.amount_cents, 0);
    return new Promise((resolve) =>
      Alert.alert(`${player.display_name}'s ${money(cents)} didn't arrive?`, "The buy-in still counts, and they owe you the money.", [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Didn't arrive", onPress: () => void act(() => confirmBuyIns(unpaid.map((b) => b.id), false)).then(resolve) },
      ]),
    );
  }

  /** Everything one seat can do, and what's waiting on it. */
  function seat(line: PokerPlayerLine) {
    const isMe = line.player.id === me?.id;
    const canEdit = (runs || isMe) && (live || isOwner);
    // What you enter here counts as approved: the host's always, a co-host's for anyone but themselves.
    const approves = isOwner || (isCohost && !isMe);
    const name = isMe ? `${line.player.display_name} (you)` : line.player.display_name;
    // Paid by app is only for the bank to confirm; anything else waiting is approved. The bank's
    // own buy-in is money they already have.
    const unconfirmed = isBankSeat(line.player) ? [] : line.buyIns.filter(isUnconfirmed);
    const unconfirmedCents = unconfirmed.reduce((sum, b) => sum + b.amount_cents, 0);
    const pendingBuyIns = line.buyIns.filter((b) => !b.approved && !unconfirmed.includes(b));
    const pendingCents = pendingBuyIns.reduce((sum, b) => sum + b.amount_cents, 0);
    const cashOutPending = line.cashOut !== null && !line.approved;
    // Once a number is approved, only someone who could approve it can change it.
    const lastBuyIn = line.buyIns[line.buyIns.length - 1];
    const canCashOut = approves || !line.approved;
    const owed = owedOn(line.buyIns);
    const cashOutTitle = line.cashOut === null ? "Cash out" : "Change cash-out";

    // Credit with the bank, who can't owe themselves.
    const tab = tabs[line.player.id];
    const credit = tab && line.player.user_id !== bankId ? creditLeft(line, tab) : null;
    const creditText = accepted.includes("owed") && credit !== null ? `${money(Math.max(credit, 0))} credit left${tab.past > 0 ? `, with ${money(tab.past)} unpaid from past games` : ""}` : undefined;
    /** Whether a buy-in on credit can go ahead. Past the limit, the bank is asked and anyone else is told no. */
    const creditCovers = (cents: number) =>
      new Promise<boolean>((resolve) => {
        if (credit === null || cents <= credit) return resolve(true);
        const left = `${isMe ? "You have" : `${line.player.display_name} has`} ${money(Math.max(credit, 0))} credit left${tab.past > 0 ? ` (${money(tab.past)} unpaid from past games)` : ""}.`;
        if (!isBank) {
          Alert.alert("Over the credit limit", `${left} Only ${session.bank_id ? theBank : "the host"} can go over it.`, [{ text: "OK", onPress: () => resolve(false) }]);
          return;
        }
        Alert.alert("Go over the credit limit?", left, [
          { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
          { text: "Go over", onPress: () => resolve(true) },
        ]);
      });

    const buyInAction = async () => {
      const r = await askAmount(`Buy-in for ${line.player.display_name}`, {
        typed: settings.defaultBuyInCents,
        initial: standardCounts(chips),
        confirm: "Buy in",
      });
      if (r === null) return;
      const save = async () => {
        if (!hasBank) return act(() => addBuyIn(line.player.id, r.cents, r.counts));
        // Your own buy-in goes to the bank: pay them from here.
        if (isMe && !isBank && accepted.includes("app")) {
          payBank(r.cents, r.counts);
          return true;
        }
        const who = isMe ? "you" : line.player.display_name;
        // Only one way to pay: nothing to ask.
        const paidBy = accepted.length === 1 ? accepted[0] : await askPaidBy(`How ${isMe ? "are" : "is"} ${who} paying ${money(r.cents)}?`, accepted, lastPaidBy(line.buyIns), creditText);
        if (paidBy === null) return false;
        if (paidBy === "owed" && !(await creditCovers(r.cents))) return false;
        return act(() => addBuyIn(line.player.id, r.cents, r.counts, paidBy));
      };
      const broken = buyInLimit(settings, r.cents, line.buyIns.length === 0);
      if (broken === null) {
        await save();
        return;
      }
      const limit =
        broken === "above_max"
          ? `This game's maximum buy-in is ${money(settings.maxBuyInCents ?? 0)}.`
          : `This game's minimum buy-in is ${money(settings.minBuyInCents ?? 0)}.`;
      const title = broken === "above_max" ? "Over the maximum" : "Under the minimum";
      if (!approves) {
        Alert.alert(title, `${limit} The host can add a different amount for you.`);
        return;
      }
      Alert.alert(title, `${limit} Add ${money(r.cents)} for ${line.player.display_name} anyway?`, [
        { text: "Cancel", style: "cancel" },
        { text: "Add anyway", onPress: () => void save() },
      ]);
    };
    /** Opens the pay sheet for your own buy-in, paid to the bank. Nothing is added until you say it's paid. */
    const payBank = (cents: number, counts: ChipCounts | null) => {
      const add = (paidBy: PaidBy, via?: "venmo" | "zelle") => attempt(() => addBuyIn(line.player.id, cents, counts, paidBy, via));
      const others: OtherWay[] = [
        { key: "app", title: "Another payment app", detail: "Or if you’ve already paid", button: `I paid ${money(cents)}`, onPick: () => add("app") },
      ];
      if (accepted.includes("cash")) others.push({ key: "cash", title: "Cash", detail: approves ? `Hand it to ${bankName}` : session.bank_id ? `Hand it to ${bankName}, then it gets approved` : `${theBank} approves it`, button: `Buy in ${money(cents)} with cash`, onPick: () => add("cash") });
      if (accepted.includes("owed"))
        others.push({
          key: "owed",
          title: paidByLabel("owed"),
          detail: creditText ?? "Pay it back later",
          button: `Buy in ${money(cents)} on credit`,
          onPick: async () => ((await creditCovers(cents)) ? add("owed") : ""),
        });
      setPaying({
        payeeId: bankId,
        payeeName: bankName,
        title: "Buy in",
        cents,
        currency,
        detail: `Goes to ${bankName}, the bank tonight`,
        others,
        after: `Yes counts the buy-in straight away. ${theBank} checks the money arrived before the night ends.`,
        onPaid: add,
      });
    };
    /** Offers to put some of a payout toward past games, if the player agrees. Gives how much was taken. */
    const takeOlderDebts = async (due: number): Promise<number> => {
      const older = (tab?.past ?? 0) + (tab?.taken ?? 0);
      const most = Math.min(older, due);
      if (most === 0) return 0;
      const pick = await new Promise<number>((resolve) =>
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title: `${line.player.display_name} owes ${money(older)} from past games`,
            message: `Tonight's payout is ${money(due)}. Only take it off if they agree.`,
            options: [`Take off ${money(most)}`, "Another amount", "Pay it all out"],
            cancelButtonIndex: 2,
          },
          resolve,
        ),
      );
      const cents = pick === 0 ? most : pick === 1 ? await promptMoney("Take off how much?", `Up to ${money(most)}.`) : 0;
      const take = Math.min(cents ?? 0, most);
      if (take === (tab?.taken ?? 0) && take === 0) return 0;
      return (await act(() => takeFromPayout(line.player.id, take))) ? take : 0;
    };
    /**
     * Before any money goes back to someone, whether what they sent came in. Gives how much of
     * it didn't (they owe that now), or null to leave the payout for later.
     */
    const checkArrived = async (): Promise<number | null> => {
      if (unconfirmed.length === 0) return 0;
      const who = line.player.display_name;
      if (!isBank) {
        Alert.alert(`${who}'s ${money(unconfirmedCents)} isn't confirmed`, `${theBank} confirms it arrived first. Then mark the payout from their menu.`);
        return null;
      }
      const answer = await new Promise<"yes" | "no" | null>((resolve) =>
        Alert.alert(`Confirm ${who}'s ${money(unconfirmedCents)} first`, "They're cashing out, but you haven't checked that buy-in yet. Did the money arrive?", [
          { text: "Arrived", onPress: () => resolve("yes") },
          { text: "Didn't arrive", onPress: () => resolve("no") },
          { text: "Not now", style: "cancel", onPress: () => resolve(null) },
        ]),
      );
      if (answer === null) return null;
      const ids = unconfirmed.map((b) => b.id);
      if (!(await act(() => confirmBuyIns(ids, answer === "yes")))) return null;
      return answer === "yes" ? 0 : unconfirmedCents;
    };
    /**
     * After a cash-out is settled: says what to actually hand them once what they owe comes
     * off, and marks how it's paid: cash, app, or some of each. Cancelling leaves it unmarked,
     * to do later from the menu.
     */
    const payOut = async (cents: number) => {
      if (!hasBank) return;
      const missing = await checkArrived();
      if (missing === null) return;
      const owes = owed + missing;
      const { pay: due, stillOwes } = cashOutWithDebt(cents, owes);
      const taken = await takeOlderDebts(due);
      const pay = due - taken;
      const why = owes + taken > 0 ? `They cashed out ${money(cents)}, and ${money(owes + taken)} went to what they owed.` : undefined;
      if (pay === 0) {
        if (owes + taken > 0) Alert.alert(stillOwes > 0 ? `${line.player.display_name} still owes ${money(stillOwes)}` : `${line.player.display_name} is all square`, why);
        return;
      }
      const available = availableNow(summary, [line.player.id], appPayouts, tabs, payable);
      const best = richestWay(available, payable);
      const someOfEach = async (): Promise<number | null> => {
        const byApp = await promptMoney("How much by payment app?", `The rest of ${money(pay)} is cash.`);
        if (byApp === null || byApp <= pay) return byApp;
        Alert.alert("That's too much", `There's only ${money(pay)} to pay out.`);
        return null;
      };
      const paidOut = (byApp: number) => attempt(() => setCashOutPaid(line.player.id, byApp));
      // The money comes from the bank, so only they get the buttons that send it.
      if (isBank && !isMe) {
        setPaying({
          payeeId: line.player.user_id,
          payeeName: line.player.display_name,
          cents: pay,
          currency,
          detail: why ?? `${line.player.display_name}'s cash-out`,
          // Only the ways this session takes, starting with whichever has the most money left.
          links: payable.includes("app"),
          start: best === "cash" ? "cash" : undefined,
          others: [
            { key: "cash", title: "Cash", detail: `Hand it over · ${money(Math.max(available.cash, 0))} left`, button: `I paid ${money(pay)} in cash`, onPick: () => paidOut(0) },
            { key: "app", title: "Another payment app", detail: "Or if you’ve already paid", button: `I paid ${money(pay)}`, onPick: () => paidOut(pay) },
            {
              key: "both",
              title: "Some of each",
              detail: "Part by app, the rest in cash",
              button: "Enter the split",
              onPick: async () => {
                const byApp = await someOfEach();
                return byApp === null ? "" : paidOut(byApp);
              },
            },
          ].filter((o) => (o.key === "both" ? payable.length > 1 : payable.includes(o.key as MoneyWay))),
          after: null,
          onPaid: () => paidOut(pay),
        });
        return;
      }
      const title = `Pay ${isMe ? "yourself" : line.player.display_name} ${money(pay)}`;
      // One way to pay: nothing to ask.
      if (payable.length === 1) {
        await act(() => setCashOutPaid(line.player.id, best === "app" ? pay : 0));
        return;
      }
      const ways: MoneyWay[] = best === "app" ? ["app", "cash"] : ["cash", "app"];
      const how = await new Promise<number>((resolve) =>
        ActionSheetIOS.showActionSheetWithOptions(
          { title, message: why, options: [...ways.map((w) => `${paidByLabel(w)} (${money(Math.max(available[w], 0))} left)`), "Some of each", "Cancel"], cancelButtonIndex: 3 },
          resolve,
        ),
      );
      if (how > 2) return;
      const byApp = how === 2 ? await someOfEach() : ways[how] === "app" ? pay : 0;
      if (byApp === null) return;
      await act(() => setCashOutPaid(line.player.id, byApp));
    };
    const approveOut = async () => {
      if (await act(() => approveCashOut(line.player.id))) await payOut(line.cashOut ?? 0);
    };
    const cashOutAction = async () => {
      const mine = countsOf(line.player.cash_out_chips);
      // The chips still in the pot, counting this player's earlier cash-out as back in it.
      const available = ledger
        ? Object.fromEntries(ledger.colours.map((c) => [c.chip.color, c.left + (mine?.[c.chip.color] ?? 0)]))
        : undefined;
      const r = await askAmount(`Cash out ${line.player.display_name}`, {
        message: chips.length > 0
          ? "Count each colour they're leaving with."
          : full ? potMessage(unaccountedFor(summary), money) : undefined,
        typed: line.cashOut ?? undefined,
        // Changing a cash-out starts from the chips counted last time.
        initial: mine ?? undefined,
        confirm: "Cash out",
        // A player who busted cashes out with no chips.
        allowZero: true,
        available: full && ledger && ledger.typedBuyIns === 0 ? available : undefined,
      });
      if (r === null) return;
      const { cents, counts } = r;
      if (!isMe) {
        if (await act(() => setCashOut(line.player.id, cents, counts))) await payOut(cents);
        return;
      }
      // Your own cash-out: confirm it, then open your note and photos.
      Alert.alert(`Cash out ${money(cents)}?`, approves ? undefined : "The host approves it, and you're free to join another session.", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Cash out",
          onPress: async () => {
            if (await act(() => setCashOut(line.player.id, cents, counts))) router.push(`/session/${session.id}/wrap-up`);
          },
        },
      ]);
    };
    // They've paid up: every buy-in they owed for is marked with how they paid.
    const paidUp = async () => {
      const how = await askPaidBy(`How did ${line.player.display_name} pay?`, payable);
      if (how === null) return;
      await act(async () => {
        for (const b of line.buyIns.filter((x) => paidByOf(x) === "owed")) await setBuyInPaidBy(b.id, how);
        // Their cash-out went towards what they owed, so it goes out the same way and only the rest came in.
        if (line.cashOut) await setCashOutPaid(line.player.id, how === "app" ? line.cashOut : 0);
      });
    };
    const lastPaid = lastBuyIn ? paidByOf(lastBuyIn) : null;
    const changePaidBy = async () => {
      const how = await askPaidBy(`How was the ${money(lastBuyIn.amount_cents)} buy-in paid?`, accepted);
      if (how !== null) await act(() => setBuyInPaidBy(lastBuyIn.id, how));
    };

    // A seat nothing has happened on yet can be taken away. Only the host can give up the host's.
    const isHostSeat = !!line.player.user_id && line.player.user_id === session.owner_id;
    const canRemoveSeat =
      live && !!view.onRemoveSeat && (isMe || (runs && !isHostSeat)) && line.buyIns.length === 0 && line.cashOut === null;
    const removeSeat = () => view.onRemoveSeat?.(line.player);

    const bankItems: MenuItem[] = [];
    if (hasBank && approves && canEdit && line.cashOut !== null) {
      const { pay: due } = cashOutWithDebt(line.cashOut, owed);
      const pay = due - Math.min(tab?.taken ?? 0, due);
      const byApp = appPayouts[line.player.id];
      const how = byApp === undefined ? "Not marked" : byApp >= pay ? paidByLabel("app") : byApp > 0 ? `${money(byApp)} app, rest cash` : paidByLabel("cash");
      if (due > 0) bankItems.push({ label: `Paid out by: ${how}`, run: () => void payOut(line.cashOut ?? 0) });
    }
    if (hasBank && approves && canEdit && lastBuyIn) {
      const { stillOwes } = cashOutWithDebt(line.cashOut ?? 0, owed);
      // Once the night is over it's paid off from their tab instead.
      if (stillOwes > 0 && live) bankItems.push({ label: `Paid what ${isMe ? "you" : "they"} owe (${money(stillOwes)})`, run: () => void paidUp() });
      bankItems.push({ label: `Last buy-in paid by: ${lastPaid ? paidByLabel(lastPaid) : "Not marked"}`, run: () => void changePaidBy() });
    }

    // The host runs everyone else from a "..." menu, so the screen stays calm.
    const menu: MenuItem[] = [];
    if (runs && canEdit && !isMe) {
      if (pendingBuyIns.length > 0)
        menu.push({ label: `Approve buy-ins (${money(pendingCents)})`, run: () => void act(() => confirmBuyIns(pendingBuyIns.map((b) => b.id), true)) });
      if (cashOutPending)
        menu.push({ label: `Approve cash-out (${money(line.cashOut ?? 0)})`, run: () => void approveOut() });
      menu.push({ label: "Add buy-in", run: () => void buyInAction() });
      menu.push({ label: line.cashOut === null ? "Cash out" : "Edit cash-out", run: () => void cashOutAction() });
      menu.push(...bankItems);
      if (canRemoveSeat) menu.push({ label: "Take off the table", run: removeSeat, destructive: true });
    } else if (isOwner && canEdit) {
      menu.push(...bankItems);
    }
    const showMenu = () => {
      const options = [...menu.map((m) => m.label), "Cancel"];
      const destructive = menu.findIndex((m) => m.destructive);
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: line.player.display_name,
          options,
          cancelButtonIndex: menu.length,
          destructiveButtonIndex: destructive >= 0 ? destructive : undefined,
        },
        (index) => menu[index]?.run(),
      );
    };

    // What's waiting on the host, in one short line.
    const waiting = [
      pendingBuyIns.length > 0 ? `${money(pendingCents)} buy-in` : null,
      cashOutPending ? "cash-out" : null,
    ].filter((w): w is string => w !== null);

    return { line, isMe, canEdit, approves, name, waiting, unconfirmedCents, menu, showMenu, buyInAction, cashOutAction, approveOut, canCashOut, cashOutTitle, canRemoveSeat, removeSeat };
  }

  const seats = summary.lines.map(seat);
  const mine = seats.find((s) => s.isMe) ?? null;
  const playing = summary.lines.filter((l) => (full ? l.cashOut === null : l.player.is_live)).length;
  const cashedOut = summary.lines.reduce((sum, l) => sum + (l.cashOut ?? 0), 0);
  // What's waiting on you across the table, e.g. "Ryan's buy-in · Ethan's cash-out".
  const waitingOnMe = runs ? pendingApprovals(summary, session.owner_id, myId, bankId) : [];
  // Every payment the bank hasn't answered, whoever is looking.
  const toConfirm = full ? summary.lines.flatMap((l) => (isBankSeat(l.player) ? [] : l.buyIns.filter(isUnconfirmed))) : [];
  const approvals = waitingOnMe.filter((a) => a.kind !== "payment");
  const payments = waitingOnMe.filter((a) => a.kind === "payment");
  const waitingOnHost = waitingOnMe.map((a) => `${a.line.player.display_name}'s ${a.kind === "payment" ? "payment" : a.kind === "buy_in" ? "buy-in" : "cash-out"}`);
  const board: ScoreBoardRow[] = [
    ...(full ? [{ label: "Pot", value: money(summary.pot), tone: "gold" as const }] : []),
    ...(hasBank && live && view.bankName ? [{ label: "Bank", value: isBank ? `${view.bankName} (you)` : view.bankName }] : []),
    ...(live ? [{ label: "Playing", value: `${playing} of ${summary.lines.length}` }] : []),
    ...(mine && mine.line.buyIns.length > 0
      ? [{ label: "Your buy-ins", value: `${money(mine.line.buyInTotal)}${mine.line.buyIns.length > 1 ? ` · ${mine.line.buyIns.length}` : ""}` }]
      : []),
    ...(mine && mine.line.result !== null
      ? [{ label: "Your result", value: money(mine.line.result, true), tone: mine.line.result >= 0 ? ("win" as const) : ("loss" as const) }]
      : []),
    ...(me && places[me.id] ? [{ label: "Your place", value: `${ordinal(places[me.id])} of ${summary.lines.length}` }] : []),
  ];
  const stakes = [describePokerSettings(settings, currency), session.money_mode === "settle" ? "Settle up" : "Bank"].join(" · ");

  const openDebts = () => router.push(`/group/${session.group_id}/debts` as Href);
  const bankCard = (
    <BankCard summary={summary} appPayouts={appPayouts} tabs={tabs} payable={payable} onOpenDebts={isBank && !live ? openDebts : undefined} currency={currency} />
  );

  const tools = view.hostTools;
  /** Opens Change the bank, once every payment to this bank has been answered. */
  function openChangeBank() {
    if (toConfirm.length > 0) {
      Alert.alert(`${isBank ? "Confirm" : `${theBank} has to confirm`} ${plural(toConfirm.length, "payment")} first`, "They went to this bank, so nobody else can check them later.");
      return;
    }
    setChangingBank(true);
  }
  // Who could take it: the host, co-hosts, and anyone still playing with an account.
  const bankCandidates: BankCandidate[] = [
    ...(session.owner_id && view.hostName ? [{ userId: session.owner_id, name: view.hostName, detail: "Host", isHost: true }] : []),
    ...(view.cohosts ?? []).map((c) => ({ userId: c.userId, name: c.name, detail: "Co-host" })),
    ...players.flatMap((p) => (p.user_id && p.is_live ? [{ userId: p.user_id, name: p.display_name, detail: "Still playing" }] : [])),
  ].filter((c, i, all) => c.userId !== bankId && all.findIndex((o) => o.userId === c.userId) === i);
  // The settings on the Host tab. A co-host has none.
  const settingRows: SettingRow[] = [
    ...(tools ? [tools.cohosts] : []),
    ...(hasBank && isOwner ? [{ label: "Payments you accept", value: accepted.map((p) => (p === "app" ? "App" : paidByLabel(p))).join(", "), onPress: () => setPaymentsOpen(true) }] : []),
    ...(hasBank && live && (isBank || isOwner) && !isWaiting(bankChange) ? [{ label: "Bank", value: isBank ? "You" : theBank, onPress: openChangeBank }] : []),
    ...(hasBank && isBank && accepted.includes("owed") ? [{ label: "Credit limits and debts", onPress: openDebts }] : []),
    ...(tools ? [tools.handOver] : []),
  ];
  /** Ends the night: straight on if the numbers are all in, or by way of the final chips. */
  const endNight = () => (readyToEnd(summary) ? tools?.onEnd() : setClosing(true));

  /** Saves everyone's final chips, approves the ones that were already right, then marks how each was paid. */
  const closeTable = (counted: Record<string, number>, byApp: Record<string, number>) =>
    act(async () => {
      const changes = closeChanges(summary.lines, counted, (l) => isOwner || l.player.id !== me?.id);
      if (changes.set.length > 0) await setCashOuts(session.id, changes.set);
      for (const id of changes.approve) await approveCashOut(id);
      for (const [id, cents] of Object.entries(byApp)) await setCashOutPaid(id, cents);
    });

  return (
    <View style={styles.wrap}>
      {chipCount.sheet}
      {closing && hosting ? (
        <CloseTableSheet
          lines={summary.lines}
          currency={currency}
          lockedId={!isOwner && mine?.line.approved ? me?.id : null}
          past={Object.fromEntries(Object.entries(tabs).map(([id, t]) => [id, t.past]))}
          payouts={hasBank ? { payable, marked: appPayouts, skipId: isOwner ? null : me?.id, available: (ids) => availableNow(summary, ids, appPayouts, tabs, payable) } : null}
          onSave={closeTable}
          onApproveBuyIns={(playerId) => act(() => approveBuyIns(playerId))}
          onContinue={
            tools
              ? () => {
                  setClosing(false);
                  tools.onEnd();
                }
              : undefined
          }
          onClose={() => setClosing(false)}
        />
      ) : null}
      {changingBank && hosting && hasBank ? (
        <ChangeBankSheet
          candidates={bankCandidates}
          holding={bankHolding(summary)}
          unpaidCents={bankNow(summary, appPayouts, tabs, payable).unmarkedOut}
          started={buyIns.length > 0}
          bankName={isBank ? null : theBank}
          hostOption={isOwner ? { on: isBank && !!me && !me.is_live } : null}
          currency={currency}
          onChange={(change) => attempt(() => changeBank(session.id, change))}
          onClose={() => setChangingBank(false)}
        />
      ) : null}
      {live && bankChange ? (
        <BankChangeCard
          change={bankChange}
          myId={myId}
          nowCents={runs ? bankHolding(summary).cents : null}
          canCancel={isBank || isOwner}
          currency={currency}
          onAnswer={(a) => act(() => answerBankChange(bankChange.id, a))}
          onCancel={() => act(() => cancelBankChange(bankChange.id))}
        />
      ) : null}
      {live && hasBank && isBank && me && !me.is_live && !bankChange && playing > 0 ? (
        <View style={styles.waiting}>
          <Text style={styles.waitingTitle}>You’ve cashed out and you’re still the bank</Text>
          <Text style={styles.detail}>If you’re leaving, hand the bank to someone who’s staying.</Text>
          <Button title="Change the bank" variant="secondary" onPress={openChangeBank} />
        </View>
      ) : null}
      {paying ? <PaySheet {...paying} onClose={() => setPaying(null)} /> : null}
      {paymentsOpen && hosting && isOwner ? (
        <PaymentsSheet accepted={accepted} onSet={(next) => act(() => setSessionPayments(session.id, next))} onClose={() => setPaymentsOpen(false)} />
      ) : null}
      <View style={[styles.hero, live && styles.heroLive]}>
        {view.hero}
        <Text style={styles.detail}>{stakes}</Text>
        <ScoreBoard rows={board} />
        {mine && mine.canEdit ? (
          <>
            <View style={styles.actions}>
              <View style={styles.action}>
                <Button title="Buy in" onPress={mine.buyInAction} />
              </View>
              {mine.canCashOut ? (
                <View style={styles.action}>
                  <Button title={mine.cashOutTitle} variant="secondary" onPress={mine.cashOutAction} />
                </View>
              ) : null}
            </View>
            {mine.waiting.length > 0 ? (
              <Text style={styles.pending}>{`Waiting for the host to approve: ${mine.waiting.join(" and ")}`}</Text>
            ) : null}
            {mine.unconfirmedCents > 0 ? (
              <Text style={styles.pending}>{`Unconfirmed: ${money(mine.unconfirmedCents)}. It counts already, and ${bankName} confirms it once the money arrives.`}</Text>
            ) : null}
            {debtLine(mine.line, money, tabs[mine.line.player.id], !live) ? <Text style={styles.pending}>{debtLine(mine.line, money, tabs[mine.line.player.id], !live)}</Text> : null}
            {mine.canRemoveSeat ? (
              <Pressable accessibilityRole="button" accessibilityLabel={isOwner ? "Give up your seat" : "Leave session"} onPress={mine.removeSeat} hitSlop={8}>
                <Text style={styles.link}>{isOwner ? "Not playing? Give up your seat" : "Joined by mistake? Leave session"}</Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
      </View>
      {waitingOnHost.length > 0 && tab !== "host" ? (
        <Pressable
          accessibilityRole={hosting ? "button" : undefined}
          accessibilityLabel={`Waiting on you: ${waitingOnHost.join(", ")}`}
          onPress={hosting ? () => setTab("host") : undefined}
          style={({ pressed }) => [styles.waiting, pressed && hosting && styles.pressed]}
        >
          <Text style={styles.waitingTitle}>{`Waiting on you · ${waitingOnHost.length}`}</Text>
          <Text style={styles.detail}>{waitingOnHost.join(" · ")}</Text>
        </Pressable>
      ) : null}
      {full && summary.difference !== null && summary.difference !== 0 ? (
        <View style={styles.alert}>
          <Text style={styles.warning} accessibilityRole="alert">
            {`Cash-outs are ${money(Math.abs(summary.difference))} ${summary.difference > 0 ? "over" : "under"} the buy-ins.${live ? " The host can fix the numbers, or end with the difference written down." : " Nobody's result was changed."}`}
          </Text>
        </View>
      ) : null}
      {full ? <SegmentedTabs<PanelTab>
        label="Session sections"
        tabs={hosting ? HOST_TABS : PLAYER_TABS}
        value={tab}
        onChange={setTab}
        format={(t) => (t === "table" ? `Table (${summary.lines.length})` : t === "pot" ? "Pot" : t === "activity" ? "Activity" : waitingOnMe.length > 0 ? `Host (${waitingOnMe.length})` : "Host")}
      /> : null}
      {tab === "table" ? (
        <>
          <View style={styles.sectionLine}>
            <SectionTitle>At the table</SectionTitle>
            {view.onAddGuest ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Add a guest" onPress={view.onAddGuest} hitSlop={8}>
                <Text style={styles.link}>+ Add a guest</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.card}>
            {(full ? seats : inPlace(seats)).map((st, i) => (full || st.isMe ? renderSeat(st, i === 0) : renderHiddenSeat(st.line.player, i === 0)))}
          </View>
          {full ? null : <Text style={styles.note}>{hiddenNote(numbers, live)}</Text>}
        </>
      ) : tab === "pot" ? (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Money</Text>
            <ScoreBoard
              rows={[
                { label: "Handed out", value: `${money(summary.pot)} · ${plural(buyIns.length, "buy-in")}` },
                { label: "Back in", value: `${money(cashedOut)} · ${plural(summary.lines.filter((l) => l.cashOut !== null).length, "cash-out")}` },
                { label: "Still on the table", value: money(summary.pot - cashedOut), tone: "gold" },
              ]}
            />
            {ledger ? null : <ScoreBoard rows={potExtras(summary, buyIns, money)} />}
          </View>
          {/* Once it has ended there's no Host tab, so the host finds the bank here. */}
          {hasBank && isOwner && !live ? bankCard : null}
          {ledger ? <ChipLedgerCard ledger={ledger} allCashedOut={summary.allCashedOut} currency={currency} /> : null}
        </>
      ) : tab === "host" ? (
        <>
          {payments.length > 0 ? (
            <>
              <View style={styles.sectionLine}>
                <SectionTitle>{`Payments to confirm · ${payments.length}`}</SectionTitle>
                {payments.length > 1 ? <Pill title="All arrived" busy={approving === "all"} onPress={allArrived} /> : null}
              </View>
              <View style={styles.card}>{payments.map((p, i) => renderPayment(p, i === 0))}</View>
              <Text style={styles.note}>Check each one in Venmo or your bank. If it didn’t arrive, the buy-in still counts and they owe you the money.</Text>
            </>
          ) : null}
          <SectionTitle>{approvals.length > 0 ? `To approve · ${approvals.length}` : "To approve"}</SectionTitle>
          <View style={styles.card}>
            {approvals.length === 0 ? <Text style={styles.nothing}>Nothing waiting. New buy-ins and cash-outs show up here.</Text> : null}
            {approvals.map((a, i) => renderApproval(a, i === 0))}
          </View>
          {hasBank ? bankCard : null}
          {settingRows.length > 0 ? (
            <>
              <SectionTitle>Game settings</SectionTitle>
              <SettingRows rows={settingRows} />
            </>
          ) : null}
          {tools?.onCancel ? (
            <Button title="Cancel session" variant="danger" onPress={tools.onCancel} />
          ) : tools ? (
            <>
              <Button title="End session" variant="danger" disabled={toConfirm.length > 0 || isWaiting(bankChange)} onPress={endNight} />
              {toConfirm.length > 0 ? (
                <Text style={styles.note}>{`${isBank ? "Confirm" : `${theBank} has to confirm`} ${plural(toConfirm.length, "payment")} to end the session.`}</Text>
              ) : isWaiting(bankChange) ? (
                <Text style={styles.note}>The bank has to finish changing hands before you can end the session.</Text>
              ) : null}
            </>
          ) : summary.lines.length > 0 ? (
            <>
              <Button title="Count final chips" onPress={() => setClosing(true)} />
              <Text style={styles.note}>Only the host can end the session.</Text>
            </>
          ) : null}
        </>
      ) : (
        <ActivityLog players={players} buyIns={buyIns} edits={edits} currency={currency} startedAt={session.started_at} myPlayerId={me?.id} undoOf={undoOf} full />
      )}
    </View>
  );

  /** Undoing a line of the activity: your own until it's approved, then whoever could approve it. */
  function undoOf(e: PokerActivity): (() => void) | null {
    const st = seats.find((x) => x.line.player.id === e.player?.id);
    if (!st || !st.canEdit) return null;
    const whose = st.isMe ? "your" : `${st.line.player.display_name}'s`;
    const ask = (what: string, message: string, undo: () => Promise<unknown>) => () =>
      Alert.alert(`Undo ${whose} ${money(e.amountCents)} ${what}?`, message, [
        { text: "Cancel", style: "cancel" },
        { text: "Undo", style: "destructive", onPress: () => void act(undo) },
      ]);
    if (e.kind === "cash_out") {
      if (!live || !(st.approves || !st.line.approved)) return null;
      return ask("cash-out", `${st.isMe ? "You're" : `${st.line.player.display_name} is`} back in the game. If it was already paid out, the money has to come back.`, () => undoCashOut(st.line.player.id));
    }
    const buyIn = st.line.buyIns.find((b) => b.id === e.key);
    if (!buyIn || !(st.approves || !buyIn.approved)) return null;
    return ask(e.kind === "rebuy" ? "rebuy" : "buy-in", "It no longer counts. If it was already paid, the money has to go back.", () => removeBuyIn(buyIn.id));
  }

  /** Asks once, then confirms every payment waiting. */
  function allArrived() {
    const total = payments.reduce((sum, p) => sum + p.cents, 0);
    Alert.alert(`All ${payments.length} payments arrived?`, `${money(total)} in all.`, [
      { text: "Cancel", style: "cancel" },
      { text: "All arrived", onPress: () => void answer("all", () => act(() => confirmBuyIns(payments.flatMap((p) => p.buyIns.map((b) => b.id)), true))) },
    ]);
  }

  /** Shows a button as busy while its answer is saved. */
  async function answer(key: string, save: () => Promise<unknown>) {
    setApproving(key);
    await save();
    setApproving(null);
  }

  /** A buy-in paid by app, for the host to match to what came in. */
  function renderPayment(p: PendingApproval, first: boolean) {
    const { player } = p.line;
    const [buyIn] = p.buyIns;
    const what = `${player.display_name}'s ${money(p.cents)}`;
    return (
      <View key={buyIn.id} style={[styles.payment, !first && styles.divider]}>
        <View style={styles.paymentTop}>
          <Avatar name={player.display_name} size={38} />
          <View style={styles.flex}>
            <Text style={styles.name}>{`${player.display_name} · ${money(p.cents)}`}</Text>
            <Text style={styles.detail}>{`${viaLabel(buyIn)} · ${activityTime(buyIn.created_at, session.started_at)}`}</Text>
          </View>
        </View>
        <View style={styles.paymentPills}>
          <Pill title="Didn’t arrive" onPress={() => void didntArrive(player, p.buyIns)} label={`${what} didn’t arrive`} />
          <Pill title="Arrived" primary busy={approving === buyIn.id} onPress={() => void answer(buyIn.id, () => act(() => confirmBuyIns([buyIn.id], true)))} label={`${what} arrived`} />
        </View>
      </View>
    );
  }

  /** One number waiting on the host. A buy-in can be declined; a wrong cash-out is changed from the seat's menu. */
  function renderApproval(a: PendingApproval, first: boolean) {
    const { player } = a.line;
    const key = `${player.id}:${a.kind}`;
    const what = a.kind === "buy_in" ? "buy-in" : "cash-out";
    const approve = async () => {
      setApproving(key);
      const st = seats.find((x) => x.line.player.id === player.id);
      await (a.kind === "buy_in" || !st ? act(() => confirmBuyIns(a.buyIns.map((b) => b.id), true)) : st.approveOut());
      setApproving(null);
    };
    const decline = () =>
      Alert.alert(`Decline ${player.display_name}'s buy-in?`, `${money(a.cents)} comes off the table. They can send it again.`, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Decline",
          style: "destructive",
          onPress: () =>
            void act(async () => {
              for (const b of a.buyIns) await removeBuyIn(b.id);
            }),
        },
      ]);
    return (
      <View key={key} style={[styles.seat, !first && styles.divider]}>
        <Avatar name={player.display_name} size={38} />
        <View style={styles.flex}>
          <Text style={styles.name}>{player.display_name}</Text>
          <Text style={styles.detail}>{`${money(a.cents)} ${what}`}</Text>
        </View>
        {a.kind === "buy_in" ? <Pill title="Decline" onPress={decline} label={`Decline ${player.display_name}'s buy-in`} /> : null}
        <Pill title="Approve" primary busy={approving === key} onPress={() => void approve()} label={`Approve ${player.display_name}'s ${what}`} />
      </View>
    );
  }

  /** Best first once places are in; until then, you first and everyone else as they sat down. */
  function inPlace(all: typeof seats) {
    return [...all].sort((a, b) => (places[a.line.player.id] ?? 0) - (places[b.line.player.id] ?? 0) || Number(b.isMe) - Number(a.isMe));
  }

  /** A player whose numbers aren't yours to see: who they are, whether they're still in, and their place. */
  function renderHiddenSeat(player: SessionPlayer, first: boolean) {
    return (
      <View key={player.id} style={[styles.seat, !first && styles.divider]}>
        <Avatar name={player.display_name} size={38} />
        <View style={styles.flex}>
          <View style={styles.nameLine}>
            <ProfileLink userId={player.user_id} name={player.display_name} style={styles.name}>
              {player.display_name}
            </ProfileLink>
            {live ? <Text style={[styles.tag, player.is_live ? styles.tagLive : styles.tagOut]}>{player.is_live ? "PLAYING" : "OUT"}</Text> : null}
          </View>
        </View>
        {places[player.id] ? <Text style={styles.place}>{ordinal(places[player.id])}</Text> : null}
      </View>
    );
  }

  /** One player's row at the table. */
  function renderSeat(st: ReturnType<typeof seat>, first: boolean) {
    const { line } = st;
    const out = line.cashOut !== null;
    const lines = chipLines(line);
    return (
      <View key={line.player.id} style={[styles.seat, !first && styles.divider]}>
        <Avatar name={line.player.display_name} size={38} />
        <View style={styles.flex}>
          <View style={styles.nameLine}>
            <ProfileLink userId={st.isMe ? null : line.player.user_id} name={line.player.display_name} style={styles.name}>
              {st.name}
            </ProfileLink>
            <Text style={[styles.tag, out ? styles.tagOut : styles.tagLive]}>{out ? "OUT" : live ? "PLAYING" : "IN"}</Text>
            {st.unconfirmedCents > 0 && (runs || st.isMe) ? <Text style={[styles.tag, styles.tagWaiting]}>{`UNCONFIRMED ${money(st.unconfirmedCents)}`}</Text> : null}
          </View>
          <Text style={styles.detail}>
            {`In for ${money(line.buyInTotal)}`}
            {line.buyIns.length > 1 ? ` (${line.buyIns.length} buy-ins)` : ""}
            {line.cashOut !== null ? ` · cashed out ${money(line.cashOut)}` : live ? " · playing" : " · not cashed out"}
          </Text>
          {lines.map((l) => (
            <Text key={l} style={styles.chipLine}>
              {l}
            </Text>
          ))}
          {runs && !st.isMe && debtLine(line, money, tabs[line.player.id], !live) ? <Text style={styles.pending}>{debtLine(line, money, tabs[line.player.id], !live)}</Text> : null}
          {st.waiting.length > 0 && runs && !st.isMe ? <Text style={styles.pending}>{`To approve: ${st.waiting.join(" and ")}`}</Text> : null}
        </View>
        {line.result !== null ? (
          <Text style={[styles.result, line.result >= 0 ? styles.win : styles.loss]}>{money(line.result, true)}</Text>
        ) : null}
        {st.menu.length > 0 ? (
          <Pressable
            onPress={st.showMenu}
            accessibilityRole="button"
            accessibilityLabel={`Options for ${line.player.display_name}`}
            hitSlop={12}
            style={({ pressed }) => [styles.more, st.waiting.length > 0 && styles.moreAlert, pressed && styles.pressed]}
          >
            <Text style={[styles.moreText, st.waiting.length > 0 && styles.moreTextAlert]}>•••</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  /** A player's chips by colour, in and out, when they were counted. */
  function chipLines(line: (typeof summary.lines)[number]): string[] {
    if (chips.length === 0) return [];
    const counted = line.buyIns.map((b) => countsOf(b.chip_counts)).filter((c): c is ChipCounts => c !== null);
    const out: string[] = [];
    if (counted.length > 0) {
      out.push(`Chips in: ${describeCounts(chips, counted.reduce(addCounts, {}))}`);
    }
    const cashed = line.cashOut !== null ? countsOf(line.player.cash_out_chips) : null;
    if (cashed) out.push(`Chips out: ${describeCounts(chips, cashed)}`);
    return out;
  }
}

function messageFor(code: string): string {
  switch (code) {
    case "not_allowed":
      return "Only the player, the host or a co-host can change these numbers.";
    case "over_credit_limit":
      return "That's more than the credit left. Only the bank can go over it.";
    case "payment_not_accepted":
      return "This session doesn't take that way of paying.";
    case "not_found":
      return "That buy-in isn't there any more.";
    case "payments_not_confirmed":
      return "Some payments to the old bank aren't confirmed yet. They have to answer those first.";
    case "bank_changing":
      return "The bank is already changing hands.";
    case "invalid_user":
      return "They can't take the bank. Pick the host, a co-host or someone still playing.";
    case "own_numbers":
      return "The host has to approve your own numbers.";
    case "session_ended":
      return "This session has ended. Only its host can fix numbers now.";
    case "invalid_amount":
      return "That amount is not allowed.";
    case "invalid_chips":
      return "Those chips don't match this game's chip set.";
    case "buy_in_above_max":
      return "That's over this game's maximum buy-in. The host can add it for you.";
    case "buy_in_below_min":
      return "That's under this game's minimum buy-in. The host can add it for you.";
    case "no_cash_out":
      return "There is no cash-out to approve yet.";
    case "playing_elsewhere":
      return "They're playing in another game now, so this cash-out can't be undone.";
    case "already_approved":
      return "The host has approved this, so only the host can change it now.";
    default:
      return "Check your connection and try again.";
  }
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  name: { color: colors.text, fontSize: 17, fontWeight: "700" },
  result: { fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"] },
  win: { color: colors.win },
  loss: { color: colors.loss },
  detail: { color: colors.muted, fontSize: 14 },
  actions: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
  action: { flexGrow: 1 },
  warning: { color: colors.accent, fontSize: 15, fontWeight: "600" },
  pending: { color: colors.accent, fontSize: 14 },
  note: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  place: { color: colors.text, fontSize: 16, fontWeight: "700" },
  chipLine: { color: colors.muted, fontSize: 13 },
  rowEnd: { flexDirection: "row", alignItems: "center", gap: space.sm },
  more: {
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  moreAlert: { borderColor: colors.accent },
  moreText: { color: colors.muted, fontSize: 16, fontWeight: "800", letterSpacing: 1 },
  moreTextAlert: { color: colors.accent },
  pressed: { opacity: 0.6 },
  hero: {
    gap: space.sm + 2,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  heroLive: { borderColor: "#2F5A3E" },
  link: { color: colors.accent, fontSize: 15, fontWeight: "600" },
  waiting: {
    gap: 2,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  waitingTitle: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  alert: {
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
  },
  card: {
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  nothing: { color: colors.muted, fontSize: 14, paddingVertical: space.sm + 4 },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: "700", paddingVertical: space.sm },
  sectionLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  seat: { flexDirection: "row", alignItems: "center", gap: space.sm + 4, paddingVertical: space.sm + 4 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  flex: { flex: 1, gap: 2 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  tag: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
    overflow: "hidden",
  },
  tagOut: { color: colors.muted, borderColor: colors.border },
  tagLive: { color: colors.win, borderColor: colors.win },
  tagWaiting: { color: colors.accent, borderColor: colors.accent },
  payment: { gap: space.sm, paddingVertical: space.sm + 4 },
  paymentTop: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  paymentPills: { flexDirection: "row", justifyContent: "flex-end", gap: space.sm },
});
