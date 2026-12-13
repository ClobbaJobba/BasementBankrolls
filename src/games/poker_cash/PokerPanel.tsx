import { Alert, StyleSheet, Text, View } from 'react-native';

import { toApiError } from '../../api/rpc';
import type { BuyIn } from '../../api/types';
import { formatMoney } from '../../lib/money';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { promptMoney } from '../../ui/promptMoney';
import { colors, space } from '../../ui/theme';
import type { SessionView } from '../types';
import { addBuyIn, removeBuyIn, setCashOut } from './api';
import { describePokerSettings, type PokerSettings } from './settings';
import { summarizePoker } from './summary';

export function PokerPanel(view: SessionView) {
  const { players, gameData, currency, me, isOwner, session, refresh } = view;
  const buyIns = (gameData.poker_cash as BuyIn[] | undefined) ?? [];
  const summary = summarizePoker(players, buyIns);
  const live = session.status === 'live';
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
      <Text style={styles.detail}>{describePokerSettings(settings, currency)}</Text>
      {summary.lines.map((line) => {
        const canEdit = (isOwner || line.player.id === me?.id) && (live || isOwner);
        const name = line.player.id === me?.id ? `${line.player.display_name} (you)` : line.player.display_name;
        return (
          <Card key={line.player.id}>
            <View style={styles.row}>
              <Text style={styles.name}>{name}</Text>
              {line.result !== null ? (
                <Text style={[styles.result, line.result >= 0 ? styles.win : styles.loss]}>{money(line.result, true)}</Text>
              ) : null}
            </View>
            <Text style={styles.detail}>
              {`In for ${money(line.buyInTotal)}`}
              {line.buyIns.length > 1 ? ` (${line.buyIns.length} buy-ins)` : ''}
              {line.cashOut !== null ? ` · chip stack ${money(line.cashOut)}` : live ? ' · playing' : ' · no chip stack yet'}
            </Text>
            {canEdit ? (
              <View style={styles.actions}>
                <View style={styles.action}>
                  <Button
                    title="Buy in"
                    variant="secondary"
                    onPress={async () => {
                      const cents = await promptMoney(`Buy-in for ${line.player.display_name}`, undefined, settings.defaultBuyInCents);
                      if (cents !== null) await act(() => addBuyIn(line.player.id, cents));
                    }}
                  />
                </View>
                <View style={styles.action}>
                  <Button
                    title="Chip stack"
                    variant="secondary"
                    onPress={async () => {
                      const cents = await promptMoney(
                        `Final chip stack for ${line.player.display_name}`,
                        'How much are their chips worth?',
                        line.cashOut ?? undefined,
                      );
                      if (cents !== null) await act(() => setCashOut(line.player.id, cents));
                    }}
                  />
                </View>
                {line.buyIns.length > 0 ? (
                  <View style={styles.action}>
                    <Button
                      title="Undo buy-in"
                      variant="secondary"
                      onPress={() => {
                        const last = line.buyIns[line.buyIns.length - 1];
                        Alert.alert('Remove last buy-in?', money(last.amount_cents), [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Remove', style: 'destructive', onPress: () => void act(() => removeBuyIn(last.id)) },
                        ]);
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
            {`Chip stacks are ${money(Math.abs(summary.difference))} ${summary.difference > 0 ? 'over' : 'under'} the buy-ins. Someone's numbers may be off.`}
          </Text>
        </Card>
      ) : null}
    </View>
  );
}

function messageFor(code: string): string {
  switch (code) {
    case 'not_allowed':
      return 'Only the player or the session owner can change these numbers.';
    case 'session_ended':
      return 'This session has ended. Only its owner can fix numbers now.';
    case 'invalid_amount':
      return 'That amount is not allowed.';
    default:
      return 'Check your connection and try again.';
  }
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { color: colors.text, fontSize: 17, fontWeight: '700' },
  result: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  win: { color: colors.win },
  loss: { color: colors.loss },
  detail: { color: colors.muted, fontSize: 14 },
  actions: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  action: { flexGrow: 1 },
  warning: { color: colors.accent, fontSize: 15, fontWeight: '600' },
});
