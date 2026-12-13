import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { inviteTokenFrom, listMyGroups } from '../../api/groups';
import { getMyLiveSession } from '../../api/sessions';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { colors, space } from '../../ui/theme';
import { Body, Title } from '../../ui/Title';

/** "4 people" / "1 person". */
export function peopleCount(n: number): string {
  return `${n} ${n === 1 ? 'person' : 'people'}`;
}

/** Asks for an invite link or code, then opens the join screen for it. */
export function promptJoinGroup() {
  Alert.prompt('Join a group', 'Paste the invite link (or code) a group owner or admin sent you.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Join',
      onPress: (text?: string) => {
        const token = inviteTokenFrom(text ?? '');
        if (token) router.push(`/join/${token}`);
        else Alert.alert("That doesn't look like an invite", 'Ask a group owner or admin to share the invite link again.');
      },
    },
  ]);
}

/** The Groups tab: join or create a group, your live session if any, and your groups. */
export function HomeScreen() {
  const groups = useAsync(listMyGroups, []);
  const liveSession = useAsync(getMyLiveSession, []);

  useFocusEffect(
    useCallback(() => {
      void groups.reload();
      void liveSession.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  return (
    <Screen scroll>
      <Title>Your groups</Title>
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button title="Join a group" variant="secondary" onPress={promptJoinGroup} />
        </View>
        <View style={styles.flex}>
          <Button title="Create a group" onPress={() => router.push('/group/new')} />
        </View>
      </View>
      {liveSession.data ? (
        <Card onPress={() => router.push(`/session/${liveSession.data!.sessionId}`)} label="Back to your live session">
          <Row left="You're in a live session" sub={liveSession.data.groupName} right="Open" />
        </Card>
      ) : null}
      {groups.data && groups.data.length === 0 ? (
        <Body muted>No groups yet. Create one, or join with an invite link from a friend.</Body>
      ) : null}
      {(groups.data ?? []).map((g) => (
        <Card key={g.id} onPress={() => router.push(`/group/${g.id}`)} label={g.name}>
          <View style={styles.groupTop}>
            <Text style={styles.groupName} numberOfLines={1}>
              {g.name}
            </Text>
            <Text style={styles.count}>{peopleCount(g.memberNames.length)}</Text>
          </View>
          {/* As many names as fit on one line; the rest trail off with "…". */}
          <Text style={styles.names} numberOfLines={1}>
            {g.memberNames.join(', ')}
          </Text>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
  groupTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm },
  groupName: { color: colors.text, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  count: { color: colors.muted, fontSize: 14 },
  names: { color: colors.muted, fontSize: 14, marginTop: space.xs },
});
