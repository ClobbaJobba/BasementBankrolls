import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Share, StyleSheet, Text, View } from 'react-native';

import { getGroup } from '../../api/groups';
import { cancelGameNight } from '../../api/nights';
import { toApiError } from '../../api/rpc';
import { moneyModeLabel } from '../../api/types';
import { useAuth } from '../../lib/auth';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { IconButton } from '../../ui/IconButton';
import { ProfileLink } from '../../ui/ProfileLink';
import { ScoreBoard, type ScoreBoardRow } from '../../ui/ScoreBoard';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { startNight } from './actions';
import { AnswerButtons } from './AnswerButtons';
import { hostedBy, inviteText, myAnswerText, nightDate, nightDay, nightErrorText, nightTime, personBadge, seatedCount, seatsLeftText, seatsText, setupText, waitlistCount } from './nightText';
import { useNight } from './useNight';

/**
 * A game night (route /night/<id>), the same page for everyone: when, where, the setup and
 * seats, your In / Maybe / Out, and who's coming. Whoever runs it also gets Start the game,
 * and ••• to change it (the host) or call it off.
 */
export function NightScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const state = useNight(id);
  const [starting, setStarting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (!state.data) return state.error ? <ErrorView onRetry={state.reload} /> : <Loading />;
  const { night, people } = state.data;
  if (!night) {
    return (
      <Screen>
        <Body muted>This game isn’t here any more, or it’s in a group you’re not in.</Body>
      </Screen>
    );
  }
  const n = night;
  const open = n.status === 'scheduled';
  const isHost = !!profile && n.hostId === profile.id;
  const seated = seatedCount(n);
  const waiting = waitlistCount(n);

  async function invite() {
    try {
      const group = await getGroup(n.groupId);
      await Share.share({ message: inviteText(n, group.invite_token) });
    } catch {
      Alert.alert("Couldn't make the invite", 'Check your connection and try again.');
    }
  }

  function callOff() {
    Alert.alert('Call off this game?', `${nightDate(n.startsAt)}, ${nightTime(n.startsAt)} comes off everyone's Coming up. This can't be undone.`, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Call it off',
        style: 'destructive',
        onPress: async () => {
          try {
            await cancelGameNight(n.id);
            router.back();
          } catch (e) {
            Alert.alert("Couldn't call it off", nightErrorText(toApiError(e).code));
          }
        },
      },
    ]);
  }

  function showMenu() {
    const items = [...(isHost ? [{ title: 'Change this game', run: () => router.push(`/night/${n.id}/edit`) }] : []), { title: 'Call it off', run: callOff }];
    ActionSheetIOS.showActionSheetWithOptions(
      { options: [...items.map((i) => i.title), 'Cancel'], cancelButtonIndex: items.length, destructiveButtonIndex: items.length - 1 },
      (i) => items[i]?.run(),
    );
  }

  const hasSeat = n.myAnswer === 'in' && myAnswerText(n) === 'In';
  const rows: ScoreBoardRow[] = [
    { label: 'Game', value: setupText(n) },
    { label: 'Money', value: moneyModeLabel(n.moneyMode) },
    { label: 'Seats', value: seatsText(n), tone: 'gold' },
    ...(waiting > 0 ? [{ label: 'Waitlist', value: String(waiting) }] : []),
    ...(open && (n.address || !(isHost || hasSeat)) ? [{ label: 'Address', value: n.address ?? "Shows once you're in" }] : []),
  ];

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          title: n.groupName,
          headerRight: open && n.canManage ? () => <IconButton symbol="ellipsis" fallback="•••" label="Game options" onPress={showMenu} size={20} /> : undefined,
        }}
      />
      <View style={styles.hero}>
        <View style={styles.badgeLine}>
          <Badge title={n.status === 'cancelled' ? 'Called off' : n.status === 'started' ? 'Started' : nightDay(n.startsAt, new Date())} tone={open ? 'gold' : 'muted'} />
          <Text style={styles.detail}>{hostedBy(n, profile?.id)}</Text>
        </View>
        <Text style={styles.time} accessibilityRole="header">
          {nightTime(n.startsAt)}
        </Text>
        <Text style={styles.detail}>{[nightDate(n.startsAt), n.place].filter(Boolean).join(' · ')}</Text>
        <ScoreBoard rows={rows} />
        {n.note ? <Text style={styles.note}>{n.note}</Text> : null}
        {n.status === 'started' && n.sessionId ? <Button title="Open the session" onPress={() => router.push(`/session/${n.sessionId}`)} /> : null}
        {open ? (
          <View style={styles.actions}>
            {n.canManage ? (
              <View style={styles.flex}>
                <Button title="Start the game" busy={starting} onPress={() => startNight(n, setStarting, true)} />
              </View>
            ) : null}
            <View style={styles.flex}>
              <Button title="Invite" variant="secondary" onPress={() => void invite()} />
            </View>
          </View>
        ) : null}
        {open && n.canManage ? <Text style={styles.caption}>{`Seats the ${seated} ${seated === 1 ? 'person' : 'people'} who ${seated === 1 ? 'is' : 'are'} in`}</Text> : null}
      </View>

      {open ? (
        <>
          <SectionTitle>Are you in?</SectionTitle>
          <AnswerButtons nightId={n.id} answer={n.myAnswer} onAnswered={state.reload} />
          <Text style={styles.detail}>
            {n.myAnswer === 'in' && !hasSeat ? `${myAnswerText(n)}. You move up when someone drops out.` : (seatsLeftText(n) ?? '')}
          </Text>
        </>
      ) : null}

      <SectionTitle>{open ? 'Who’s coming' : 'Who answered'}</SectionTitle>
      <FormGroup>
        {people.map((p) => {
          // A host who isn't playing is still there, so not just "Out".
          const badge = p.userId === n.hostId && p.answer === 'out' ? ({ title: 'Hosting', tone: 'gold' } as const) : personBadge(p, n.seats);
          return (
            <View key={p.userId} style={styles.person}>
              <Avatar name={p.displayName} path={p.avatarUrl} size={38} />
              <View style={styles.flex}>
                <ProfileLink userId={p.userId} name={p.displayName} style={styles.name} />
              </View>
              <Badge title={badge.title} tone={badge.tone} />
            </View>
          );
        })}
      </FormGroup>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { padding: space.md, gap: space.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  badgeLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  detail: { color: colors.muted, fontSize: 14 },
  time: { color: colors.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  note: { color: colors.text, fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  caption: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  flex: { flex: 1 },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: space.sm + 2 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
});
