import DateTimePicker from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { getGroup, listGroupMembers } from '../../api/groups';
import { toApiError } from '../../api/rpc';
import { removePhotoFiles } from '../../api/photos';
import { deleteSession, loadSession } from '../../api/sessions';
import type { FlipLogRow, GroupMember } from '../../api/types';
import { useAuth } from '../../lib/auth';
import { formatMoney, parseMoney } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import type { LogFormProps } from '../types';
import { saveFlip } from './api';
import { flipPot } from './results';

interface Loaded {
  currency: string;
  members: GroupMember[];
  existing: { name: string; playedAt: Date; priceCents: number; playerUserIds: string[]; winnerUserId: string | null } | null;
}

async function loadForm(groupId: string, sessionId: string | null): Promise<Loaded> {
  const [group, members, session] = await Promise.all([
    getGroup(groupId),
    listGroupMembers(groupId),
    sessionId ? loadSession(sessionId) : Promise.resolve(null),
  ]);
  const log = session?.gameData.flips as FlipLogRow | null | undefined;
  return {
    currency: group.currency,
    members,
    existing:
      session && log
        ? {
            name: session.session.name === 'Flip' ? '' : (session.session.name ?? ''),
            playedAt: new Date(session.session.started_at),
            priceCents: log.price_cents,
            playerUserIds: session.players.flatMap((p) => (p.user_id ? [p.user_id] : [])),
            winnerUserId: session.players.find((p) => p.id === log.winner_id)?.user_id ?? null,
          }
        : null,
  };
}

/** Flip error codes, in words. */
export function flipErrorText(code: string): string {
  switch (code) {
    case 'not_in_group':
      return 'Everyone in the flip has to be in this group.';
    case 'not_allowed':
      return 'Only whoever logged this flip, or the group owner or admins, can change it.';
    case 'text_too_long':
      return 'Keep the name under 60 characters.';
    default:
      return 'Check your connection and try again.';
  }
}

/** Log a flip (or edit one): the price to join, who was in it, and who won. */
export function FlipForm({ groupId, sessionId }: LogFormProps) {
  const state = useAsync(() => loadForm(groupId, sessionId), [groupId, sessionId]);
  if (!state.data) return state.error ? <ErrorView onRetry={state.reload} /> : <Loading />;
  return <Form key={sessionId ?? 'new'} groupId={groupId} sessionId={sessionId} loaded={state.data} />;
}

function Form({ groupId, sessionId, loaded }: LogFormProps & { loaded: Loaded }) {
  const { profile } = useAuth();
  const { currency, members, existing } = loaded;
  const [price, setPrice] = useState(existing ? (existing.priceCents / 100).toFixed(2) : '');
  // A new flip starts with you in it.
  const [playerIds, setPlayerIds] = useState<string[]>(existing?.playerUserIds ?? (profile ? [profile.id] : []));
  const [winner, setWinner] = useState<string | null>(existing?.winnerUserId ?? null);
  const [day, setDay] = useState(existing?.playedAt ?? new Date());
  const [name, setName] = useState(existing?.name ?? '');
  const [errors, setErrors] = useState<{ price?: string; players?: string; winner?: string }>({});
  const [busy, setBusy] = useState(false);

  const parsed = parseMoney(price);
  const priceCents = parsed.ok && parsed.cents > 0 ? parsed.cents : null;
  const chosen = members.filter((m) => playerIds.includes(m.userId));
  const winnerName = chosen.find((m) => m.userId === winner)?.displayName;

  function toggle(userId: string) {
    setPlayerIds((ids) => (ids.includes(userId) ? ids.filter((id) => id !== userId) : [...ids, userId]));
    if (winner === userId) setWinner(null);
  }

  async function save() {
    const next = {
      price: priceCents ? undefined : 'Enter what each player put in.',
      players: chosen.length >= 2 ? undefined : 'Pick at least two players.',
      winner: winner && playerIds.includes(winner) ? undefined : 'Pick who won.',
    };
    setErrors(next);
    if (next.price || next.players || next.winner || !priceCents || !winner) return;
    setBusy(true);
    try {
      const id = await saveFlip(sessionId, {
        groupId,
        priceCents,
        playerUserIds: chosen.map((m) => m.userId),
        winnerUserId: winner,
        playedAt: day,
        name,
      });
      if (sessionId) router.back();
      else router.replace(`/session/${id}`);
    } catch (e) {
      Alert.alert("Couldn't save the flip", flipErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    if (!sessionId) return;
    Alert.alert('Delete this flip?', "It comes off everyone's Bankroll and the feed. This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete flip',
        style: 'destructive',
        onPress: async () => {
          try {
            await removePhotoFiles(await deleteSession(sessionId));
            router.dismissTo(`/group/${groupId}`);
          } catch {
            Alert.alert("Couldn't delete the flip", 'Only whoever logged it, or the group owner or admins, can delete it.');
          }
        },
      },
    ]);
  }

  return (
    <Screen scroll>
      <TextField
        label="Price to join"
        hint="What each player put in."
        value={price}
        onChangeText={setPrice}
        keyboardType="decimal-pad"
        placeholder="20.00"
        error={errors.price}
      />
      <View style={styles.group} accessibilityLabel="Players">
        <Text style={styles.label}>Players</Text>
        {members.map((m) => {
          const selected = playerIds.includes(m.userId);
          return (
            <Pressable
              key={m.userId}
              accessibilityRole="checkbox"
              accessibilityLabel={m.displayName}
              accessibilityState={{ checked: selected }}
              onPress={() => toggle(m.userId)}
              style={[styles.player, selected && styles.playerOn]}
            >
              <Text style={[styles.playerText, selected && styles.playerTextOn]}>
                {`${m.displayName} (@${m.username})${m.userId === profile?.id ? ' · you' : ''}`}
              </Text>
              <Text style={[styles.playerText, selected && styles.playerTextOn]}>{selected ? '✓' : ''}</Text>
            </Pressable>
          );
        })}
        {errors.players ? <Text style={styles.error}>{errors.players}</Text> : null}
      </View>
      {chosen.length >= 2 ? (
        <Chips
          label="Winner"
          options={chosen.map((m) => m.userId)}
          value={winner ?? ''}
          onChange={setWinner}
          format={(id) => chosen.find((m) => m.userId === id)?.displayName ?? ''}
        />
      ) : null}
      {errors.winner ? <Text style={styles.error}>{errors.winner}</Text> : null}
      {priceCents && chosen.length >= 2 ? (
        <Text style={styles.math}>
          {`Pot ${formatMoney(flipPot({ priceCents, playerIds }), currency)}. ` +
            (winnerName
              ? `${winnerName} is up ${formatMoney(priceCents * (chosen.length - 1), currency)}; everyone else is down ${formatMoney(priceCents, currency)}.`
              : `The winner is up ${formatMoney(priceCents * (chosen.length - 1), currency)}; everyone else is down ${formatMoney(priceCents, currency)}.`)}
        </Text>
      ) : null}
      <View style={styles.line}>
        <Text style={styles.label}>Date</Text>
        <DateTimePicker
          value={day}
          mode="date"
          display="compact"
          maximumDate={new Date()}
          onChange={(_e, d) => d && setDay(d)}
          accessibilityLabel="Date of the flip"
        />
      </View>
      <TextField label="Name (optional)" placeholder="Flip" value={name} onChangeText={setName} maxLength={60} />
      <Text style={styles.hint}>{"It goes on everyone's Bankroll and the feed."}</Text>
      <Button title={sessionId ? 'Save changes' : 'Log flip'} onPress={save} busy={busy} />
      {sessionId ? <Button title="Delete flip" variant="danger" onPress={confirmDelete} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.xs },
  label: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  player: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  playerOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  playerText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  playerTextOn: { color: colors.background },
  math: { color: colors.text, fontSize: 15 },
  hint: { color: colors.muted, fontSize: 13 },
  error: { color: colors.danger },
});
