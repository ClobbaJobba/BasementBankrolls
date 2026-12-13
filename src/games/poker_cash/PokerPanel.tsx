import { Alert, StyleSheet, Text, View } from "react-native";

import { toApiError } from "../../api/rpc";
import type { BuyIn } from "../../api/types";
import { formatMoney } from "../../lib/money";
import { Button } from "../../ui/Button";
import { Card, SectionTitle } from "../../ui/Card";
import { promptMoney } from "../../ui/promptMoney";
import { colors, space } from "../../ui/theme";
import type { SessionView } from "../types";
import {
  addBuyIn,
  approveBuyIns,
  approveCashOut,
  removeBuyIn,
  setCashOut,
} from "./api";
import { describePokerSettings, type PokerSettings } from "./settings";
import { summarizePoker } from "./summary";

export function PokerPanel(view: SessionView) {
  const { players, gameData, currency, me, isOwner, session, refresh } = view;
  const buyIns = (gameData.poker_cash as BuyIn[] | undefined) ?? [];
  const summary = summarizePoker(players, buyIns);
  const live = session.status === "live";
  const settings = (session.settings ?? {}) as PokerSettings;
  const money = (c: number, sign = false) => formatMoney(c, currency, { sign });

  async function act(action: () => Promise<unknown>) {
    try {
      await action();
      await refresh();
    } catch (e) {
      Alert.alert("Couldn't save that", messageFor(toApiError(e).code));
    }
  }

  return (
    <View style={styles.wrap}>
      <SectionTitle>{`Poker · pot ${money(summary.pot)}`}</SectionTitle>
      <Text style={styles.detail}>
        {describePokerSettings(settings, currency)}
      </Text>
      {summary.lines.map((line) => {
        const canEdit =
          (isOwner || line.player.id === me?.id) && (live || isOwner);
        const name =
          line.player.id === me?.id
            ? `${line.player.display_name} (you)`
            : line.player.display_name;
        const pendingBuyIns = line.buyIns.filter((b) => !b.approved);
        // Once the host approves a number, only the host can change it.
        const lastBuyIn = line.buyIns[line.buyIns.length - 1];
        const canUndoBuyIn = !!lastBuyIn && (isOwner || !lastBuyIn.approved);
        const canCashOut = isOwner || !line.approved;
        return (
          <Card key={line.player.id}>
            <View style={styles.row}>
              <Text style={styles.name}>{name}</Text>
              {line.result !== null ? (
                <Text
                  style={[
                    styles.result,
                    line.result >= 0 ? styles.win : styles.loss,
                  ]}
                >
                  {money(line.result, true)}
                </Text>
              ) : null}
            </View>
            <Text style={styles.detail}>
              {`In for ${money(line.buyInTotal)}`}
              {line.buyIns.length > 1 ? ` (${line.buyIns.length} buy-ins)` : ""}
              {line.cashOut !== null
                ? ` · cashed out ${money(line.cashOut)}`
                : live
                  ? " · playing"
                  : " · not cashed out"}
            </Text>
            {pendingBuyIns.length > 0 ? (
              <Text style={styles.pending}>
                {`${money(pendingBuyIns.reduce((sum, b) => sum + b.amount_cents, 0))} in buy-ins ${isOwner ? "to approve." : "waiting for the host to approve."}`}
              </Text>
            ) : null}
            {line.cashOut !== null && !line.approved ? (
              <Text style={styles.pending}>
                {isOwner
                  ? "Check and approve this cash-out."
                  : "Cash-out waiting for the host to approve."}
              </Text>
            ) : null}
            {canEdit ? (
              <View style={styles.actions}>
                <View style={styles.action}>
                  <Button
                    title="Buy in"
                    variant="secondary"
                    onPress={async () => {
                      const cents = await promptMoney(
                        `Buy-in for ${line.player.display_name}`,
                        undefined,
                        settings.defaultBuyInCents,
                      );
                      if (cents !== null)
                        await act(() => addBuyIn(line.player.id, cents));
                    }}
                  />
                </View>
                {canCashOut ? (
                  <View style={styles.action}>
                    <Button
                      title={
                        line.cashOut === null ? "Cash out" : "Change cash-out"
                      }
                      variant="secondary"
                      onPress={async () => {
                        const self = line.player.id === me?.id && !isOwner;
                        const cents = await promptMoney(
                          `Cash out ${line.player.display_name}`,
                          self
                            ? "What were your chips worth when you left? The host approves it, and you're free to join another session now."
                            : "What were their chips worth when they left? (0 if they busted)",
                          line.cashOut ?? undefined,
                        );
                        if (cents !== null)
                          await act(() => setCashOut(line.player.id, cents));
                      }}
                    />
                  </View>
                ) : null}
                {isOwner && pendingBuyIns.length > 0 ? (
                  <View style={styles.action}>
                    <Button
                      title="Approve buy-ins"
                      onPress={() =>
                        void act(() => approveBuyIns(line.player.id))
                      }
                    />
                  </View>
                ) : null}
                {isOwner && line.cashOut !== null && !line.approved ? (
                  <View style={styles.action}>
                    <Button
                      title="Approve cash-out"
                      onPress={() =>
                        void act(() => approveCashOut(line.player.id))
                      }
                    />
                  </View>
                ) : null}
                {canUndoBuyIn ? (
                  <View style={styles.action}>
                    <Button
                      title="Undo buy-in"
                      variant="secondary"
                      onPress={() => {
                        Alert.alert(
                          "Remove last buy-in?",
                          money(lastBuyIn.amount_cents),
                          [
                            { text: "Cancel", style: "cancel" },
                            {
                              text: "Remove",
                              style: "destructive",
                              onPress: () =>
                                void act(() => removeBuyIn(lastBuyIn.id)),
                            },
                          ],
                        );
                      }}
                    />
                  </View>
                ) : null}
              </View>
            ) : null}
          </Card>
        );
      })}
      {summary.difference !== null && summary.difference !== 0 ? (
        <Card>
          <Text style={styles.warning} accessibilityRole="alert">
            {`Cash-outs are ${money(Math.abs(summary.difference))} ${summary.difference > 0 ? "over" : "under"} the buy-ins. The host needs to fix the numbers before the session can end.`}
          </Text>
        </Card>
      ) : null}
    </View>
  );
}

function messageFor(code: string): string {
  switch (code) {
    case "not_allowed":
      return "Only the player or the session owner can change these numbers.";
    case "session_ended":
      return "This session has ended. Only its owner can fix numbers now.";
    case "invalid_amount":
      return "That amount is not allowed.";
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
});
