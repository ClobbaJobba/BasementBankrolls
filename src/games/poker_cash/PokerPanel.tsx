import { router } from "expo-router";
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { toApiError } from "../../api/rpc";
import type { BuyIn } from "../../api/types";
import { formatMoney } from "../../lib/money";
import { Button } from "../../ui/Button";
import { Card, SectionTitle } from "../../ui/Card";
import { promptMoney } from "../../ui/promptMoney";
import { ProfileLink } from "../../ui/ProfileLink";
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
import { ChipLegend } from "./ChipLegend";
import { describePokerSettings, type PokerSettings } from "./settings";
import { summarizePoker, unaccountedFor } from "./summary";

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

  return (
    <View style={styles.wrap}>
      <SectionTitle>{`Poker · pot ${money(summary.pot)}`}</SectionTitle>
      {chipCount.sheet}
      <Text style={styles.detail}>
        {describePokerSettings(settings, currency)}
      </Text>
      {chips.length > 0 ? <ChipLegend chips={chips} currency={currency} /> : null}
      {summary.lines.map((line) => {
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
          if (r !== null) await act(() => addBuyIn(line.player.id, r.cents, r.counts));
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

        return (
          <Card key={line.player.id}>
            <View style={styles.row}>
              <ProfileLink userId={isMe ? null : line.player.user_id} name={line.player.display_name} style={styles.name}>
                {name}
              </ProfileLink>
              <View style={styles.rowEnd}>
                {line.result !== null ? (
                  <Text style={[styles.result, line.result >= 0 ? styles.win : styles.loss]}>
                    {money(line.result, true)}
                  </Text>
                ) : null}
                {menu.length > 0 ? (
                  <Pressable
                    onPress={showMenu}
                    accessibilityRole="button"
                    accessibilityLabel={`Options for ${line.player.display_name}`}
                    hitSlop={12}
                    style={({ pressed }) => [styles.more, waiting.length > 0 && styles.moreAlert, pressed && styles.pressed]}
                  >
                    <Text style={[styles.moreText, waiting.length > 0 && styles.moreTextAlert]}>•••</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
            <Text style={styles.detail}>
              {`In for ${money(line.buyInTotal)}`}
              {line.buyIns.length > 1 ? ` (${line.buyIns.length} buy-ins)` : ""}
              {line.cashOut !== null ? ` · cashed out ${money(line.cashOut)}` : live ? " · playing" : " · not cashed out"}
            </Text>
            {chipLines(line).map((text) => (
              <Text key={text} style={styles.chipLine}>
                {text}
              </Text>
            ))}
            {waiting.length > 0 ? (
              <Text style={styles.pending}>
                {isOwner && !isMe
                  ? `To approve: ${waiting.join(" and ")}`
                  : `Waiting for the host to approve: ${waiting.join(" and ")}`}
              </Text>
            ) : null}
            {canEdit && (isMe || !isOwner) ? (
              <View style={styles.actions}>
                <View style={styles.action}>
                  <Button title="Buy in" variant="secondary" onPress={buyInAction} />
                </View>
                {canCashOut ? (
                  <View style={styles.action}>
                    <Button title={cashOutTitle} variant="secondary" onPress={cashOutAction} />
                  </View>
                ) : null}
                {!isOwner && canUndoBuyIn ? (
                  <View style={styles.action}>
                    <Button title="Undo buy-in" variant="secondary" onPress={undoAction} />
                  </View>
                ) : null}
              </View>
            ) : null}
          </Card>
        );
      })}
      {ledger ? <ChipLedgerCard ledger={ledger} allCashedOut={summary.allCashedOut} /> : null}
      {summary.difference !== null && summary.difference !== 0 ? (
        <Card>
          <Text style={styles.warning} accessibilityRole="alert">
            {`Cash-outs are ${money(Math.abs(summary.difference))} ${summary.difference > 0 ? "over" : "under"} the buy-ins. The host needs to fix the numbers before the session can end.`}
          </Text>
        </Card>
      ) : null}
      <ActivityLog players={players} buyIns={buyIns} currency={currency} startedAt={session.started_at} myPlayerId={me?.id} />
    </View>
  );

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
});
