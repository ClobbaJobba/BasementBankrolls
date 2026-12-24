import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getMyGroupRole, listGroupMembers } from '../../api/groups';
import { getHistory } from '../../api/history';
import { listGuestSessions, listMyGuests, mergeGuest, type GuestSession } from '../../api/guests';
import { toApiError } from '../../api/rpc';
import type { GroupMember } from '../../api/types';
import { formatMoney, moneyTone } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { IconButton } from '../../ui/IconButton';
import { Pill } from '../../ui/Pill';
import { ScoreBoard, type ScoreBoardRow } from '../../ui/ScoreBoard';
import { Screen } from '../../ui/Screen';
import { SkeletonBlock } from '../../ui/Skeleton';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { nightLine } from '../groups/history';
import { shortDate } from '../stats/bankrollGraph';

/** What went wrong merging a guest, in words. */
export function mergeErrorMessage(code: string, detail: string | undefined, guestName: string, personName: string): string {
  switch (code) {
    case 'guest_in_live_session':
      return `${guestName} is still in a live session. End it first, then merge.`;
    case 'both_in_session':
      return `${guestName} and ${personName} both played ${detail ?? 'the same session'}, so they can't be the same person.`;
    case 'not_member':
      return `${personName} needs to join the group first.`;
    case 'not_allowed':
      return 'Only the group owner or admins can merge guests.';
    default:
      return 'Check your connection and try again.';
  }
}

/** The guest page's scoreboard: sessions, best and worst night, and when they last played. */
export function guestBoard(sessions: GuestSession[], money: (cents: number) => string): ScoreBoardRow[] {
  const results = sessions.flatMap((x) => (x.resultCents === null ? [] : [x.resultCents]));
  const best = Math.max(0, ...results);
  const worst = Math.min(0, ...results);
  const tone = (c: number) => (c > 0 ? ('win' as const) : c < 0 ? ('loss' as const) : undefined);
  const rows: ScoreBoardRow[] = [{ label: 'Sessions', value: String(sessions.length) }];
  if (best > 0) rows.push({ label: 'Best night', value: money(best), tone: tone(best) });
  if (worst < 0) rows.push({ label: 'Worst night', value: money(worst), tone: tone(worst) });
  if (sessions[0]) rows.push({ label: 'Last played', value: shortDate(Date.parse(sessions[0].endedAt), true) });
  return rows;
}

/**
 * A guest's page (route /guest/<id>): a hero card with their name, group and net there, a
 * scoreboard, a way to compare with them (a rivalry, like with anyone you've played), and their
 * sessions. The group's owner and admins can merge the guest into a member's account from the
 * ••• in the header once that person has joined: every session moves over and the guest is removed.
 */
export function GuestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const guests = useAsync(listMyGuests, []);
  const guest = guests.data?.find((g) => g.id === id) ?? null;
  const groupId = guest?.groupId;
  const role = useAsync(async () => (groupId ? getMyGroupRole(groupId) : null), [groupId]);
  const members = useAsync(async () => (groupId ? listGroupMembers(groupId) : []), [groupId]);
  const sessions = useAsync(() => listGuestSessions(id), [id]);
  // What they bought in for and cashed out each time: extra, so the page doesn't wait for it.
  const nights = useAsync(async () => (groupId ? getHistory(groupId, { guestId: id }) : []), [groupId, id]);
  const [merging, setMerging] = useState(false);

  if (!guests.data) return guests.error ? <ErrorView onRetry={guests.reload} /> : <Loading />;
  if (!guest) return <ErrorView message="This guest has been merged into an account or removed." />;
  const g = guest;
  const canMerge = role.data === 'owner' || role.data === 'admin';
  const tone = g.resultCents === null ? null : moneyTone(g.resultCents);
  const money = (c: number) => formatMoney(c, g.currency, { sign: true });
  const list = sessions.data ?? [];
  const lineFor = (sessionId: string) => {
    const night = nights.data?.find((n) => n.sessionId === sessionId);
    return night ? nightLine(night, g.currency) : '';
  };

  function confirmMerge(person: GroupMember) {
    Alert.alert(
      `Merge into ${person.displayName}?`,
      `${g.displayName}'s ${g.sessionsPlayed === 1 ? 'session' : `${g.sessionsPlayed} sessions`} and results move to ${person.displayName}'s account, and the guest is removed. This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Merge',
          style: 'destructive',
          onPress: async () => {
            try {
              await mergeGuest(g.id, person.userId);
              setMerging(false);
              router.replace(`/user/${person.userId}`);
            } catch (e) {
              const err = toApiError(e);
              Alert.alert("Couldn't merge", mergeErrorMessage(err.code, err.detail, g.displayName, person.displayName));
            }
          },
        },
      ],
    );
  }

  function showMenu() {
    ActionSheetIOS.showActionSheetWithOptions({ options: ['Merge into an account', 'Cancel'], cancelButtonIndex: 1 }, (i) => {
      if (i === 0) setMerging(true);
    });
  }

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          title: g.displayName,
          headerRight: canMerge ? () => <IconButton symbol="ellipsis" fallback="•••" label="Guest options" onPress={showMenu} size={20} /> : () => null,
        }}
      />
      <Card>
        <View style={styles.top}>
          <Avatar name={g.displayName} size={64} />
          <View style={styles.topText}>
            <View style={styles.nameLine}>
              <Text style={styles.name}>{g.displayName}</Text>
              <Badge title="Guest" tone="muted" />
            </View>
            <Text style={styles.sub}>{`${g.groupName} · no account yet`}</Text>
          </View>
        </View>
        {g.resultCents === null ? null : (
          <>
            <Text style={styles.label}>Net in this group</Text>
            <Text style={[styles.net, tone && { color: colors[tone] }]}>{money(g.resultCents)}</Text>
          </>
        )}
        {sessions.data ? <ScoreBoard rows={guestBoard(list, money)} /> : <SkeletonBlock width="100%" height={120} />}
        {g.resultCents === null ? (
          <Text style={styles.sub}>This group keeps its players&apos; results private.</Text>
        ) : (
          <View style={styles.compare}>
            <Button
              title="Compare with me"
              variant="secondary"
              onPress={() => router.push({ pathname: '/rival/[id]', params: { id: g.id, guest: '1' } })}
            />
          </View>
        )}
      </Card>
      {list.length > 0 ? (
        <>
          <View style={styles.sectionLine}>
            <SectionTitle>Sessions</SectionTitle>
            <Text style={styles.count}>{String(list.length)}</Text>
          </View>
          <View style={styles.list}>
            {list.map((x, i) => (
              <Pressable
                key={x.sessionId}
                accessibilityRole="button"
                accessibilityLabel={`Open ${x.title}`}
                onPress={() => router.push(`/session/${x.sessionId}`)}
                style={({ pressed }) => [styles.session, i > 0 && styles.divider, pressed && styles.pressed]}
              >
                <View style={styles.flex}>
                  <Text style={styles.sessionTitle}>{x.title}</Text>
                  <Text style={styles.sub}>{shortDate(Date.parse(x.endedAt), true)}</Text>
                  {lineFor(x.sessionId) ? <Text style={styles.sub}>{lineFor(x.sessionId)}</Text> : null}
                </View>
                {x.resultCents === null ? null : (
                  <Text style={[styles.result, moneyTone(x.resultCents) && { color: colors[moneyTone(x.resultCents)!] }]}>{money(x.resultCents)}</Text>
                )}
                <Text style={styles.chev}>›</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      {merging ? (
        <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setMerging(false)}>
          <SafeAreaView style={styles.sheet} edges={['bottom']}>
            <Text style={styles.sheetTitle} accessibilityRole="header">{`Merge ${g.displayName} into…`}</Text>
            <Text style={[styles.sub, styles.sheetSub]}>
              {`${g.sessionsPlayed === 1 ? '1 session moves' : `${g.sessionsPlayed} sessions move`} to their account.`}
            </Text>
            <ScrollView contentContainerStyle={styles.sheetBody}>
              <View style={styles.list}>
                {(members.data ?? []).map((m, i) => (
                  <View key={m.userId} style={[styles.member, i > 0 && styles.divider]}>
                    <Avatar name={m.displayName} path={m.avatarUrl} size={38} />
                    <View style={styles.flex}>
                      <Text style={styles.sessionTitle}>{m.displayName}</Text>
                      <Text style={styles.sub}>{`@${m.username}`}</Text>
                    </View>
                    <Pill title="Merge" label={`Merge into ${m.displayName}`} onPress={() => confirmMerge(m)} />
                  </View>
                ))}
              </View>
            </ScrollView>
            <View style={styles.sheetFooter}>
              <Button title="Cancel" variant="secondary" onPress={() => setMerging(false)} />
            </View>
          </SafeAreaView>
        </Modal>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.sm },
  topText: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  name: { color: colors.text, fontSize: 22, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 13 },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  net: { color: colors.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'], marginBottom: space.sm },
  compare: { marginTop: space.sm },
  sectionLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { color: colors.muted, fontSize: 13 },
  list: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  session: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 4 },
  member: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1, gap: 2 },
  sessionTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  result: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  chev: { color: colors.muted, fontSize: 20 },
  pressed: { opacity: 0.6 },
  sheet: { flex: 1, backgroundColor: colors.background },
  sheetTitle: { color: colors.text, fontSize: 22, fontWeight: '800', paddingHorizontal: space.md, paddingTop: space.md },
  sheetSub: { paddingHorizontal: space.md, paddingTop: 2, paddingBottom: space.sm },
  sheetBody: { padding: space.md },
  sheetFooter: { padding: space.md },
});
