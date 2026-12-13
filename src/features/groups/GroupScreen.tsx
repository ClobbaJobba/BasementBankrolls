import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { ActionSheetIOS, Alert, Share, StyleSheet, View } from 'react-native';

import { blockUser, listBlockedIds, reportUser, unblockUser } from '../../api/account';
import {
  approveJoinRequest,
  declineJoinRequest,
  getGroup,
  listGroupMembers,
  listJoinRequests,
} from '../../api/groups';
import { listPresets } from '../../api/presets';
import { toApiError } from '../../api/rpc';
import { listGroupSessions } from '../../api/sessions';
import { loggedGames } from '../../games/registry';
import type { GroupMember } from '../../api/types';
import { useAuth } from '../../lib/auth';
import { sessionTitle } from '../../lib/sessionTitle';
import { getGame } from '../../games/registry';
import { formatDuration, formatElapsed, formatSessionTimes } from '../../lib/time';
import { LeaderboardSection } from '../stats/LeaderboardSection';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { space } from '../../ui/theme';
import { groupErrorText } from './messages';

const roleLabel = { owner: 'Owner', admin: 'Admin', member: '' } as const;

export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const state = useAsync(async () => {
    const [group, members, sessions, presets, blocked, requests] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
      listGroupSessions(id),
      listPresets(id),
      listBlockedIds(),
      listJoinRequests(id),
    ]);
    return { group, members, sessions, presets, blocked, requests };
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  const { group, members, sessions, presets, blocked, requests } = state.data;
  const myRole = members.find((m) => m.userId === profile?.id)?.role;
  const canManage = myRole === 'owner' || myRole === 'admin';
  const liveSessions = sessions.filter((s) => s.status === 'live');
  const pastSessions = sessions.filter((s) => s.status === 'ended');

  /** Block, unblock or report another member (App Store rules require both). */
  function memberActions(m: GroupMember) {
    const isBlocked = blocked.includes(m.userId);
    const options = ['View profile', isBlocked ? 'Unblock' : 'Block', 'Report', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: m.displayName, options, cancelButtonIndex: 3, destructiveButtonIndex: isBlocked ? undefined : 1 },
      (index) => {
        if (index === 0) {
          router.push(`/user/${m.userId}`);
        } else if (index === 1) {
          void (isBlocked ? unblockUser(m.userId) : blockUser(m.userId)).then(state.reload, () =>
            Alert.alert('Something went wrong', 'Check your connection and try again.'),
          );
        } else if (index === 2) {
          Alert.prompt(`Report ${m.displayName}`, "What happened? We'll review it.", [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Send report',
              onPress: (reason?: string) => {
                if (!reason?.trim()) return;
                reportUser(m.userId, reason).then(
                  () => Alert.alert('Thanks', 'Your report was sent.'),
                  () => Alert.alert("Couldn't send the report", 'Check your connection and try again.'),
                );
              },
            },
          ]);
        }
      },
    );
  }

  function answerRequest(userId: string, approve: boolean) {
    (approve ? approveJoinRequest(group.id, userId) : declineJoinRequest(group.id, userId)).then(state.reload, (e: unknown) =>
      Alert.alert('Something went wrong', groupErrorText(toApiError(e).code)),
    );
  }

  async function invite() {
    await Share.share({
      message: `Join ${group.name} on Basement Bankrolls: open the Groups tab, tap Join a group and enter ${group.invite_token}`,
    });
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: group.name, headerShown: true }} />
      {liveSessions.map((s) => (
        <Card key={s.id} onPress={() => router.push(`/session/${s.id}`)} label="Open live session">
          <Row
            left={sessionTitle(s, presets.find((p) => p.id === s.preset_id)?.name ?? group.name)}
            aside={sessionWhen(s)}
            sub={[s.hostName ? `Hosted by ${s.hostName}` : 'Live now', gameLabel(s.game_kind)].join('\n')}
            right={formatElapsed(new Date(s.started_at), new Date())}
          />
        </Card>
      ))}
      <Button title="Start a session" onPress={() => router.push(`/group/${group.id}/new-session`)} />
      {loggedGames().map((g) => (
        <Button
          key={g.key}
          title={g.logEntry?.buttonTitle ?? `Log ${g.label}`}
          variant="secondary"
          onPress={() => router.push(`/group/${group.id}/log/${g.key}`)}
        />
      ))}
      {canManage ? (
        <Card onPress={invite} label={`Share invite code ${group.invite_token}`}>
          <Row left="Invite code" sub="Tap to share. New people still need your approval." right={group.invite_token} />
        </Card>
      ) : null}
      {canManage && requests.length > 0 ? <SectionTitle>{`Join requests (${requests.length})`}</SectionTitle> : null}
      {canManage
        ? requests.map((r) => (
            <Card key={r.userId}>
              <Row left={r.displayName} sub={`@${r.username} wants to join`} />
              <View style={styles.requestActions}>
                <View style={styles.requestAction}>
                  <Button title="Approve" onPress={() => answerRequest(r.userId, true)} />
                </View>
                <View style={styles.requestAction}>
                  <Button title="Decline" variant="secondary" onPress={() => answerRequest(r.userId, false)} />
                </View>
              </View>
            </Card>
          ))
        : null}
      <LeaderboardSection groupId={group.id} currency={group.currency} version={pastSessions.length} />
      <SectionTitle>{`Members (${members.length})`}</SectionTitle>
      {members.map((m) =>
        m.userId === profile?.id ? (
          <Card key={m.userId}>
            <Row left={`${m.displayName} (you)`} sub={`@${m.username}`} right={roleLabel[m.role]} />
          </Card>
        ) : (
          <Card key={m.userId} onPress={() => memberActions(m)} label={`Options for ${m.displayName}`}>
            <Row
              left={m.displayName}
              sub={`@${m.username}`}
              right={blocked.includes(m.userId) ? 'Blocked' : roleLabel[m.role]}
            />
          </Card>
        ),
      )}
      {pastSessions.length > 0 ? <SectionTitle>Past sessions</SectionTitle> : null}
      {pastSessions.map((s) => (
        <Card key={s.id} onPress={() => router.push(`/session/${s.id}`)} label="Open session">
          <Row
            left={sessionTitle(s, presets.find((p) => p.id === s.preset_id)?.name ?? group.name)}
            aside={sessionWhen(s)}
            sub={pastSessionLine(s)}
          />
        </Card>
      ))}
      <Button title="Game presets" variant="secondary" onPress={() => router.push(`/group/${group.id}/presets`)} />
      <Button title="Group settings" variant="secondary" onPress={() => router.push(`/group/${group.id}/settings`)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  requestActions: { flexDirection: 'row', gap: space.sm },
  requestAction: { flex: 1 },
});

/** When a session ran, shown beside its name: "Dec 13, 8:00 PM – 10:15 PM · 2h 15m", or "Started …" while live. */
export function sessionWhen(s: { started_at: string; ended_at: string | null }, timeZone?: string): string {
  const times = formatSessionTimes(s.started_at, s.ended_at, timeZone);
  return s.ended_at ? `${times} · ${formatDuration(s.started_at, s.ended_at)}` : times;
}

/** The name of a session's game type, e.g. "Poker". */
export function gameLabel(kind: string): string {
  try {
    return getGame(kind).label;
  } catch {
    return kind;
  }
}

/** "Hosted by Alice" above the game type, for a finished session. */
export function pastSessionLine(s: { hostName: string | null; game_kind: string }): string {
  return [s.hostName ? `Hosted by ${s.hostName}` : null, gameLabel(s.game_kind)].filter((l): l is string => l !== null).join('\n');
}
