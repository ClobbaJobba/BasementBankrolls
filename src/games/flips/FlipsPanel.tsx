import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { toApiError } from '../../api/rpc';
import type { FlipRow } from '../../api/types';
import { formatMoney, parseMoney } from '../../lib/money';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';
import type { SessionView } from '../types';
import { deleteFlip, leaveSession, recordFlip } from './api';
import { flipsResult } from './results';

export function FlipsPanel(view: SessionView) {
  const { players, gameData, currency, me, isOwner, session, refresh } = view;
  const flips = (gameData.flips as FlipRow[] | undefined) ?? [];
  const [adding, setAdding] = useState(false);
  const live = session.status === 'live';
  const name = (id: string) => players.find((p) => p.id === id)?.display_name ?? 'Unknown';
  const canRecord = (live && !!me) || isOwner;
  const plain = flips.map((f) => ({ aId: f.player_a_id, bId: f.player_b_id, winnerId: f.winner_id, amountCents: f.amount_cents }));

  function leave() {
    Alert.alert('Leave this session?', 'Your flips stay recorded. You can then join another session.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        onPress: async () => {
          try {
            await leaveSession(session.id);
            await refresh();
            router.push(`/session/${session.id}/wrap-up`);
          } catch {
            Alert.alert("Couldn't leave", 'Check your connection and try again.');
          }
        },
      },
    ]);
  }

  return (
    <View style={styles.wrap}>
      <SectionTitle>Players</SectionTitle>
      <Card>
        {players.map((p) => {
          const total = flipsResult(p.id, plain);
          return (
            <View key={p.id} style={styles.playerRow}>
              <Text style={styles.line}>{`${p.display_name}${p.id === me?.id ? ' (you)' : ''}${live && !p.is_live ? ' · left' : ''}`}</Text>
              <Text style={[styles.line, total > 0 ? styles.win : total < 0 ? styles.loss : null]}>
                {formatMoney(total, currency, { sign: true })}
              </Text>
            </View>
          );
        })}
      </Card>
      {live && me?.is_live && !isOwner ? <Button title="Leave session" variant="secondary" onPress={leave} /> : null}
      <SectionTitle>Flips</SectionTitle>
      {flips.length === 0 ? <Text style={styles.muted}>No flips yet.</Text> : null}
      {flips.map((f) => {
        const loser = f.winner_id === f.player_a_id ? f.player_b_id : f.player_a_id;
        const mine = me && (f.player_a_id === me.id || f.player_b_id === me.id);
        const canDelete = isOwner || (live && mine);
        return (
          <Card key={f.id}>
            <Text style={styles.line}>{`${name(f.winner_id)} beat ${name(loser)} for ${formatMoney(f.amount_cents, currency)}`}</Text>
            {canDelete ? (
              <Button
                title="Delete flip"
                variant="secondary"
                onPress={() =>
                  Alert.alert('Delete this flip?', undefined, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: async () => {
                        try {
                          await deleteFlip(f.id);
                          await refresh();
                        } catch (e) {
                          Alert.alert("Couldn't delete", toApiError(e).code);
                        }
                      },
                    },
                  ])
                }
              />
            ) : null}
          </Card>
        );
      })}
      {canRecord && players.length >= 2 ? (
        adding ? (
          <AddFlip view={view} onDone={() => setAdding(false)} />
        ) : (
          <Button title="Add flip" variant="secondary" onPress={() => setAdding(true)} />
        )
      ) : null}
    </View>
  );
}

function AddFlip({ view, onDone }: { view: SessionView; onDone(): void }) {
  const { players, me, isOwner, session, refresh } = view;
  const ids = players.map((p) => p.id);
  const label = (id: string) => players.find((p) => p.id === id)?.display_name ?? '?';
  const [a, setA] = useState(me?.id ?? ids[0]);
  const others = ids.filter((id) => id !== a);
  const [b, setB] = useState(others[0]);
  const [amount, setAmount] = useState('');
  const [winner, setWinner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const opponent = others.includes(b) ? b : others[0];

  async function save() {
    const parsed = parseMoney(amount);
    if (!parsed.ok || parsed.cents <= 0) return setError('Enter the amount of the flip.');
    if (!winner || (winner !== a && winner !== opponent)) return setError('Pick who won.');
    setBusy(true);
    try {
      await recordFlip({ sessionId: session.id, playerA: a, playerB: opponent, amountCents: parsed.cents, winner });
      await refresh();
      onDone();
    } catch (e) {
      setError(toApiError(e).code === 'not_allowed' ? 'You can only record flips you played in.' : 'Could not save the flip.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      {isOwner ? <Chips label="Player" options={ids} value={a} onChange={setA} format={label} /> : null}
      <Chips label={isOwner ? 'Against' : 'Who did you flip?'} options={others} value={opponent} onChange={setB} format={label} />
      <TextField label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="$10" />
      <Chips label="Winner" options={[a, opponent]} value={winner ?? ''} onChange={setWinner} format={label} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button title="Save flip" onPress={save} busy={busy} />
      <Button title="Cancel" variant="secondary" onPress={onDone} />
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  muted: { color: colors.muted },
  line: { color: colors.text, fontSize: 16 },
  error: { color: colors.danger },
  playerRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space.xs },
  win: { color: colors.win },
  loss: { color: colors.loss },
});
