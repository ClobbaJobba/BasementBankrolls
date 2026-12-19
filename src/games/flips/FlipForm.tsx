import DateTimePicker from '@react-native-community/datetimepicker';
import { router, Stack } from 'expo-router';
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
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { ScoreBoard } from '../../ui/ScoreBoard';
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
  const [busy, setBusy] = useState(false);

  const parsed = parseMoney(price);
  const priceCents = parsed.ok && parsed.cents > 0 ? parsed.cents : null;
  const chosen = members.filter((m) => playerIds.includes(m.userId));
  const winnerName = chosen.find((m) => m.userId === winner)?.displayName;

  function toggle(userId: string) {
    setPlayerIds((ids) => (ids.includes(userId) ? ids.filter((id) => id !== userId) : [...ids, userId]));
    if (winner === userId) setWinner(null);
  }

  const ready = !!priceCents && chosen.length >= 2 && !!winner && playerIds.includes(winner);

  async function save() {
    if (!ready || !priceCents || !winner) return;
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

  const each = priceCents ?? 0;
  const pot = flipPot({ priceCents: each, playerIds: chosen.map((m) => m.userId) });
  const playersText = `${chosen.length} ${chosen.length === 1 ? 'player' : 'players'}`;

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderTextButton title={sessionId ? 'Save' : 'Log'} bold busy={busy} disabled={!ready} onPress={() => void save()} />
          ),
        }}
      />
      <View style={styles.hero}>
        <View style={styles.heroLine}>
          <Badge title="🪙 Flip" />
          <Text style={styles.detail}>{priceCents ? `${playersText} · ${formatMoney(each, currency)} each` : playersText}</Text>
        </View>
        <Text style={[styles.big, !pot && styles.muted]}>{formatMoney(pot, currency)}</Text>
        {priceCents && chosen.length >= 2 ? (
          <View style={styles.stretch}>
            <ScoreBoard
              rows={[
                { label: winnerName ?? 'Winner', value: formatMoney(each * (chosen.length - 1), currency, { sign: true }), tone: 'win' },
                { label: 'Everyone else', value: formatMoney(-each, currency, { sign: true }), tone: 'loss' },
              ]}
            />
          </View>
        ) : null}
      </View>

      <FormGroup>
        <TextField variant="row" label="Price to join" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0.00" />
        <View style={styles.line}>
          <Text style={styles.rowLabel}>Date</Text>
          <DateTimePicker
            value={day}
            mode="date"
            display="compact"
            maximumDate={new Date()}
            onChange={(_e, d) => d && setDay(d)}
            accessibilityLabel="Date of the flip"
          />
        </View>
        <TextField variant="row" label="Name" placeholder="Flip" value={name} onChangeText={setName} maxLength={60} />
      </FormGroup>

      <SectionTitle>{`Players · ${chosen.length}`}</SectionTitle>
      <View style={styles.card} accessibilityLabel="Players">
        {members.map((m, i) => {
          const selected = playerIds.includes(m.userId);
          return (
            <Pressable
              key={m.userId}
              accessibilityRole="checkbox"
              accessibilityLabel={m.displayName}
              accessibilityState={{ checked: selected }}
              onPress={() => toggle(m.userId)}
              style={({ pressed }) => [styles.player, i > 0 && styles.divider, pressed && styles.pressed]}
            >
              <Avatar name={m.displayName} path={m.avatarUrl} size={36} />
              <View style={styles.names}>
                <Text style={styles.name} numberOfLines={1}>
                  {m.userId === profile?.id ? `${m.displayName} (you)` : m.displayName}
                </Text>
                <Text style={styles.user} numberOfLines={1}>{`@${m.username}`}</Text>
              </View>
              <View style={[styles.check, selected && styles.checkOn]}>
                {selected ? <Text style={styles.checkMark}>✓</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      {chosen.length >= 2 ? (
        <>
          <SectionTitle>Who won</SectionTitle>
          <View style={styles.winners} accessibilityRole="radiogroup" accessibilityLabel="Who won">
            {chosen.map((m) => {
              const on = winner === m.userId;
              return (
                <Pressable
                  key={m.userId}
                  accessibilityRole="radio"
                  accessibilityLabel={m.displayName}
                  accessibilityState={{ selected: on }}
                  onPress={() => setWinner(m.userId)}
                  style={({ pressed }) => [styles.winner, on && styles.winnerOn, pressed && styles.pressed]}
                >
                  <Text style={[styles.winnerText, on && styles.winnerTextOn]}>{on ? `👑 ${m.displayName}` : m.displayName}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {sessionId ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Delete flip" onPress={confirmDelete} style={styles.delete} hitSlop={8}>
          <Text style={styles.deleteText}>Delete flip</Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  heroLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  detail: { color: colors.muted, fontSize: 14 },
  big: { color: colors.accent, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 6 },
  muted: { color: colors.muted },
  stretch: { alignSelf: 'stretch', marginTop: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.sm },
  rowLabel: { color: colors.text, fontSize: 16 },
  card: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  player: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.6 },
  names: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  user: { color: colors.muted, fontSize: 13 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#3A5143', alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkMark: { color: colors.background, fontSize: 13, fontWeight: '900' },
  winners: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  winner: {
    paddingVertical: space.sm,
    paddingHorizontal: space.md - 2,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  winnerOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  winnerText: { color: colors.text, fontSize: 14.5, fontWeight: '700' },
  winnerTextOn: { color: colors.background },
  delete: { alignSelf: 'center', padding: space.sm, marginTop: space.sm },
  deleteText: { color: colors.loss, fontSize: 15.5, fontWeight: '700' },
});
