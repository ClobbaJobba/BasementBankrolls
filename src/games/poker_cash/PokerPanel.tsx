import { router } from "expo-router";
import { useState } from "react";
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { toApiError } from "../../api/rpc";
import type { BuyIn } from "../../api/types";
import { formatMoney } from "../../lib/money";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { SectionTitle } from "../../ui/Card";
import { promptMoney } from "../../ui/promptMoney";
import { ProfileLink } from "../../ui/ProfileLink";
import { ScoreBoard, type ScoreBoardRow } from "../../ui/ScoreBoard";
import { Pill } from "../../ui/Pill";
import { SegmentedTabs } from "../../ui/SegmentedTabs";
import { colors, radius, space } from "../../ui/theme";
import type { SessionView } from "../types";
import {
  addBuyIn,
  approveBuyIns,
  approveCashOut,
  removeBuyIn,
  setCashOut,
} from "./api";
import { ActivityLog } from "./ActivityLog";
import { addCounts, chipLedger, chipsOf, countsOf, describeCounts, standardCounts, type ChipCounts } from "./chips";
import { ChipLedgerCard } from "./ChipLedgerCard";
import { useChipCount } from "./ChipCountSheet";
import { buyInLimit, describePokerSettings, type PokerSettings } from "./settings";
import { pendingApprovals, summarizePoker, unaccountedFor, type PendingApproval, type PokerPlayerLine, type PokerSummary } from "./summary";

type PanelTab = "table" | "pot" | "activity" | "host";
const PLAYER_TABS: readonly PanelTab[] = ["table", "pot", "activity"];
/** Whoever runs a live session gets one more tab, for everything only they can do. */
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

interface MenuItem {
  label: string;
  run(): void;
  destructive?: boolean;
}

/** The cash-out prompt's message: what's left in the pot for this player to claim. */
export function potMessage(unaccounted: number, money: (cents: number) => string): string {
  if (unaccounted < 0) {
    return `The cash-outs are already ${money(-unaccounted)} more than the pot.`;
  }
  return `${money(unaccounted)} still unaccounted for in the pot.`;
}

export function PokerPanel(view: SessionView) {
  const { players, gameData, currency, me, isOwner, session, refresh } = view;
  const buyIns = (gameData.poker_cash as BuyIn[] | undefined) ?? [];
  const summary = summarizePoker(players, buyIns);
  const live = session.status === "live";
  const settings = (session.settings ?? {}) as PokerSettings;
  const money = (c: number, sign = false) => formatMoney(c, currency, { sign });
  const chips = chipsOf(settings);
  const chipCount = useChipCount();
  const hosting = isOwner && live;
  // A host who isn't playing has nothing on the table to look at first, so they start on Host.
  const [picked, setTab] = useState<PanelTab>(hosting && !me ? "host" : "table");
  // The Host tab goes away when the session ends or is handed over.
  const tab = picked === "host" && !hosting ? "table" : picked;
  const [approving, setApproving] = useState<string | null>(null);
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

  /** Runs an action and reloads; returns false (after saying why) if it failed. */
  async function act(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action();
      await refresh();
      return true;
    } catch (e) {
      Alert.alert("Couldn't save that", messageFor(toApiError(e).code));
      return false;
    }
  }

  /** Everything one seat can do, and what's waiting on it. */
  function seat(line: PokerPlayerLine) {
    const isMe = line.player.id === me?.id;
    const canEdit = (isOwner || isMe) && (live || isOwner);
    const name = isMe ? `${line.player.display_name} (you)` : line.player.display_name;
    const pendingBuyIns = line.buyIns.filter((b) => !b.approved);
    const pendingCents = pendingBuyIns.reduce((sum, b) => sum + b.amount_cents, 0);
    const cashOutPending = line.cashOut !== null && !line.approved;
    // Once the host approves a number, only the host can change it.
    const lastBuyIn = line.buyIns[line.buyIns.length - 1];
    const canUndoBuyIn = !!lastBuyIn && (isOwner || !lastBuyIn.approved);
    const canCashOut = isOwner || !line.approved;
    const cashOutTitle = line.cashOut === null ? "Cash out" : "Change cash-out";

    const buyInAction = async () => {
      const r = await askAmount(`Buy-in for ${line.player.display_name}`, {
        typed: settings.defaultBuyInCents,
        initial: standardCounts(chips),
        confirm: "Buy in",
      });
      if (r === null) return;
      const save = () => act(() => addBuyIn(line.player.id, r.cents, r.counts));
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
      if (!isOwner) {
        Alert.alert(title, `${limit} The host can add a different amount for you.`);
        return;
      }
      Alert.alert(title, `${limit} Add ${money(r.cents)} for ${line.player.display_name} anyway?`, [
        { text: "Cancel", style: "cancel" },
        { text: "Add anyway", onPress: () => void save() },
      ]);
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
          : potMessage(unaccountedFor(summary), money),
        typed: line.cashOut ?? undefined,
        // Changing a cash-out starts from the chips counted last time.
        initial: mine ?? undefined,
        confirm: "Cash out",
        // A player who busted cashes out with no chips.
        allowZero: true,
        available: ledger && ledger.typedBuyIns === 0 ? available : undefined,
      });
      if (r === null) return;
      const { cents, counts } = r;
      if (!isMe) {
        await act(() => setCashOut(line.player.id, cents, counts));
        return;
      }
      // Your own cash-out: confirm it, then open your note and photos.
      Alert.alert(`Cash out ${money(cents)}?`, isOwner ? undefined : "The host approves it, and you're free to join another session.", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Cash out",
          onPress: async () => {
            if (await act(() => setCashOut(line.player.id, cents, counts))) router.push(`/session/${session.id}/wrap-up`);
          },
        },
      ]);
    };
    const undoAction = () =>
      Alert.alert("Remove last buy-in?", money(lastBuyIn.amount_cents), [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: () => void act(() => removeBuyIn(lastBuyIn.id)) },
      ]);

    // A seat nothing has happened on yet can be taken away. The host's own stays while they run the session.
    const isHostSeat = !!line.player.user_id && line.player.user_id === session.owner_id;
    const canRemoveSeat =
      live && !!view.onRemoveSeat && (isOwner || isMe) && !isHostSeat && line.buyIns.length === 0 && line.cashOut === null;
    const removeSeat = () => view.onRemoveSeat?.(line.player);

    // The host runs everyone else from a "..." menu, so the screen stays calm.
    const menu: MenuItem[] = [];
    if (isOwner && canEdit && !isMe) {
      if (pendingBuyIns.length > 0)
        menu.push({ label: `Approve buy-ins (${money(pendingCents)})`, run: () => void act(() => approveBuyIns(line.player.id)) });
      if (cashOutPending)
        menu.push({ label: `Approve cash-out (${money(line.cashOut ?? 0)})`, run: () => void act(() => approveCashOut(line.player.id)) });
      menu.push({ label: "Add buy-in", run: () => void buyInAction() });
      menu.push({ label: line.cashOut === null ? "Cash out" : "Edit cash-out", run: () => void cashOutAction() });
      if (canUndoBuyIn) menu.push({ label: "Undo last buy-in", run: undoAction, destructive: true });
      if (canRemoveSeat) menu.push({ label: "Take off the table", run: removeSeat, destructive: true });
    } else if (isOwner && canEdit && canUndoBuyIn) {
      menu.push({ label: "Undo last buy-in", run: undoAction, destructive: true });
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

    return { line, isMe, canEdit, name, waiting, menu, showMenu, buyInAction, cashOutAction, undoAction, canCashOut, canUndoBuyIn, cashOutTitle, canRemoveSeat, removeSeat };
  }

  const seats = summary.lines.map(seat);
  const mine = seats.find((s) => s.isMe) ?? null;
  const playing = summary.lines.filter((l) => l.cashOut === null).length;
  const cashedOut = summary.lines.reduce((sum, l) => sum + (l.cashOut ?? 0), 0);
  // What's waiting on the host across the table, e.g. "Ryan's buy-in · Ethan's cash-out".
  const approvals = isOwner ? pendingApprovals(summary, session.owner_id) : [];
  const waitingOnHost = approvals.map((a) => `${a.line.player.display_name}'s ${a.kind === "buy_in" ? "buy-in" : "cash-out"}`);
  const board: ScoreBoardRow[] = [
    { label: "Pot", value: money(summary.pot), tone: "gold" },
    ...(live ? [{ label: "Playing", value: `${playing} of ${summary.lines.length}` }] : []),
    ...(mine && mine.line.buyIns.length > 0
      ? [{ label: "Your buy-ins", value: `${money(mine.line.buyInTotal)}${mine.line.buyIns.length > 1 ? ` · ${mine.line.buyIns.length}` : ""}` }]
      : []),
    ...(mine && mine.line.result !== null
      ? [{ label: "Your result", value: money(mine.line.result, true), tone: mine.line.result >= 0 ? ("win" as const) : ("loss" as const) }]
      : []),
  ];
  const stakes = [describePokerSettings(settings, currency), session.money_mode === "settle" ? "Settle up" : "Bank"].join(" · ");

  return (
    <View style={styles.wrap}>
      {chipCount.sheet}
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
            {mine.canUndoBuyIn && !isOwner ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Undo buy-in" onPress={mine.undoAction} hitSlop={8}>
                <Text style={styles.link}>Undo buy-in</Text>
              </Pressable>
            ) : null}
            {mine.canRemoveSeat ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Leave session" onPress={mine.removeSeat} hitSlop={8}>
                <Text style={styles.link}>Joined by mistake? Leave session</Text>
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
      {summary.difference !== null && summary.difference !== 0 ? (
        <View style={styles.alert}>
          <Text style={styles.warning} accessibilityRole="alert">
            {`Cash-outs are ${money(Math.abs(summary.difference))} ${summary.difference > 0 ? "over" : "under"} the buy-ins. The host needs to fix the numbers before the session can end.`}
          </Text>
        </View>
      ) : null}
      <SegmentedTabs<PanelTab>
        label="Session sections"
        tabs={hosting ? HOST_TABS : PLAYER_TABS}
        value={tab}
        onChange={setTab}
        format={(t) => (t === "table" ? `Table ${summary.lines.length}` : t === "pot" ? "Pot" : t === "activity" ? "Activity" : approvals.length > 0 ? `Host ${approvals.length}` : "Host")}
      />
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
            {seats.map((st, i) => renderSeat(st, i === 0))}
          </View>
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
          {ledger ? <ChipLedgerCard ledger={ledger} allCashedOut={summary.allCashedOut} /> : null}
        </>
      ) : tab === "host" ? (
        <>
          <SectionTitle>{approvals.length > 0 ? `To approve · ${approvals.length}` : "To approve"}</SectionTitle>
          <View style={styles.card}>
            {approvals.length === 0 ? <Text style={styles.nothing}>Nothing waiting. New buy-ins and cash-outs show up here.</Text> : null}
            {approvals.map((a, i) => renderApproval(a, i === 0))}
          </View>
          {view.hostTools}
        </>
      ) : (
        <ActivityLog players={players} buyIns={buyIns} currency={currency} startedAt={session.started_at} myPlayerId={me?.id} full />
      )}
    </View>
  );

  /** One number waiting on the host. A buy-in can be declined; a wrong cash-out is changed from the seat's menu. */
  function renderApproval(a: PendingApproval, first: boolean) {
    const { player } = a.line;
    const key = `${player.id}:${a.kind}`;
    const what = a.kind === "buy_in" ? "buy-in" : "cash-out";
    const approve = async () => {
      setApproving(key);
      await act(() => (a.kind === "buy_in" ? approveBuyIns(player.id) : approveCashOut(player.id)));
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
              for (const b of a.line.buyIns.filter((x) => !x.approved)) await removeBuyIn(b.id);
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
          {st.waiting.length > 0 && isOwner && !st.isMe ? <Text style={styles.pending}>{`To approve: ${st.waiting.join(" and ")}`}</Text> : null}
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
      return "Only the player or the session owner can change these numbers.";
    case "session_ended":
      return "This session has ended. Only its owner can fix numbers now.";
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
});
