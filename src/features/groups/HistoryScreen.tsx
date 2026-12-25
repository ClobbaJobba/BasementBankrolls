import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { getGroup, listGroupMembers } from '../../api/groups';
import { countFinishedSessions, getHistory } from '../../api/history';
import { useAuth } from '../../lib/auth';
import { formatMoney, moneyTone } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { ScoreBoard } from '../../ui/ScoreBoard';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { inOutText } from '../feed/inOut';
import { PastGames } from '../logs/PastGames';
import { historyBoard, nightResult } from './history';

/**
 * Someone's history in a group (route /group/<id>/history?user=<user>): every finished session
 * they played there, listed like You > Sessions. Yours opens from
 * the group's page, anyone else's from their row on Members. Guests have it on their own page.
 */
export function HistoryScreen() {
  const { id, user } = useLocalSearchParams<{ id: string; user: string }>();
  const { profile } = useAuth();
  const state = useAsync(async () => {
    const [group, members, nights, total] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
      getHistory(id, { userId: user }),
      countFinishedSessions(id).catch(() => null),
    ]);
    return { group, person: members.find((m) => m.userId === user) ?? null, nights, total };
  }, [id, user]);

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { group, person, nights, total } = state.data;
  const money = (c: number) => formatMoney(c, group.currency, { sign: true });
  const net = nights.reduce((sum, n) => sum + nightResult(n), 0);
  const tone = moneyTone(net);
  const mine = user === profile?.id;

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: mine ? 'Your history' : 'History' }} />
      <Card>
        <View style={styles.top}>
          <Avatar name={person?.displayName ?? '?'} path={person?.avatarUrl} size={56} />
          <View style={styles.flex}>
            <Text style={styles.name}>{person?.displayName ?? 'Former member'}</Text>
            <Text style={styles.sub}>{group.name}</Text>
          </View>
          <Text style={[styles.net, tone && { color: colors[tone] }]}>{money(net)}</Text>
        </View>
        <ScoreBoard rows={historyBoard(nights, total, money)} />
      </Card>
      {nights.length === 0 ? (
        <EmptyState emoji="🎲" title="No finished sessions yet" text="Every session played in this group shows up here once it ends." />
      ) : (
        <PastGames
          games={nights.map((n) => ({
            sessionId: n.sessionId,
            groupId: group.id,
            startedAt: n.startedAt,
            endedAt: n.endedAt,
            title: n.title,
            line: inOutText(n.details, group.currency) ?? '',
            cents: nightResult(n),
            currency: group.currency,
          }))}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.sm },
  flex: { flex: 1, gap: 2, minWidth: 0 },
  name: { color: colors.text, fontSize: 20, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 13 },
  net: { color: colors.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
