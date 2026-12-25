import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { askToJoin, followGroup, listSeasons, type GroupPage } from '../../api/groupPage';
import { toApiError } from '../../api/rpc';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Pill } from '../../ui/Pill';
import { ProfileLink } from '../../ui/ProfileLink';
import { Screen } from '../../ui/Screen';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { SkeletonCard } from '../../ui/Skeleton';
import { colors, space } from '../../ui/theme';
import { LeaderboardSection } from '../stats/LeaderboardSection';
import { GroupHead, HeroCard } from './GroupHead';
import { GroupNights } from './GroupNights';
import { Highlights } from './Highlights';
import { currentSeason } from './seasons';

const TABS = ['highlights', 'leaderboard', 'nights'] as const;
type Tab = (typeof TABS)[number];
const tabName: Record<Tab, string> = { highlights: 'Highlights', leaderboard: 'Leaderboard', nights: 'Nights' };

/** How far you scroll before the header shows the group's name and Follow. */
const HEADER_AT = 220;

/**
 * A public group's page for someone who isn't in it: who they are, Follow and Ask to join
 * (separate: following puts the nights in your feed and lets you comment), then Highlights,
 * Leaderboard and Nights. Live games, scheduled nights, the bank and debts never show here.
 */
export function PublicGroupScreen({ page, onChange }: { page: GroupPage; onChange(): Promise<unknown> }) {
  const [tab, setTab] = useState<Tab>('highlights');
  const [scrolled, setScrolled] = useState(false);
  const [busy, setBusy] = useState<'follow' | 'ask' | null>(null);
  const seasons = useAsync(() => listSeasons(page.id).catch(() => []), [page.id]);

  async function run(what: 'follow' | 'ask', action: () => Promise<void>) {
    setBusy(what);
    try {
      await action();
      await onChange();
    } catch (e) {
      const code = toApiError(e).code;
      if (code === 'code_only' || code === 'already_member') await onChange();
      else Alert.alert('Something went wrong', 'Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  }
  const toggleFollow = () => void run('follow', () => followGroup(page.id, !page.following));

  const count = (n: number, one: string, many: string) => (
    <View style={styles.count}>
      <Text style={styles.number}>{n}</Text>
      <Text style={styles.muted}>{n === 1 ? one : many}</Text>
    </View>
  );

  return (
    <Screen
      scroll
      scrollProps={{ scrollEventThrottle: 32, onScroll: (e) => setScrolled(e.nativeEvent.contentOffset.y > HEADER_AT) }}
    >
      <Stack.Screen
        options={{
          title: scrolled ? page.name : '',
          headerShown: true,
          headerRight: () => (scrolled && !page.following ? <Pill title="Follow" busy={busy === 'follow'} onPress={toggleFollow} label={`Follow ${page.name}`} /> : null),
        }}
      />
      <HeroCard>
        <GroupHead
          name={page.name}
          avatar={page.avatar}
          detail={
            <>
              Public group
              {page.host ? ' · hosted by ' : null}
              {page.host ? <ProfileLink userId={page.hostId} name={page.host} style={styles.host} /> : null}
            </>
          }
        />
        {page.description ? <Text style={styles.description}>{page.description}</Text> : null}
        <View style={styles.counts}>
          {count(page.followers, 'follower', 'followers')}
          {count(page.players, 'player', 'players')}
          {count(page.nights, 'night', 'nights')}
        </View>
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button title={page.following ? 'Following' : 'Follow'} variant={page.following ? 'secondary' : 'primary'} busy={busy === 'follow'} onPress={toggleFollow} />
          </View>
          {page.canAsk || page.asked ? (
            <View style={styles.flex}>
              <Button title={page.asked ? 'Asked to join' : 'Ask to join'} variant="secondary" disabled={page.asked} busy={busy === 'ask'} onPress={() => void run('ask', () => askToJoin(page.id))} />
            </View>
          ) : null}
        </View>
        {!page.canAsk && !page.asked ? <Text style={styles.muted}>Join by code only. Ask someone in the group for it.</Text> : null}
      </HeroCard>
      <SegmentedTabs<Tab> label="Group sections" tabs={TABS} value={tab} onChange={setTab} format={(t) => tabName[t]} />
      {tab === 'nights' ? (
        <GroupNights
          groupId={page.id}
          empty={{ emoji: '🎲', title: 'No nights yet', text: 'Finished games show up here, with their photos and results.' }}
        />
      ) : !seasons.data ? (
        <SkeletonCard lines={3} block={0} />
      ) : tab === 'highlights' ? (
        <Highlights
          groupId={page.id}
          currency={page.currency}
          season={currentSeason(seasons.data, new Date())}
          onLeaderboard={() => setTab('leaderboard')}
          onNights={() => setTab('nights')}
        />
      ) : (
        <LeaderboardSection groupId={page.id} currency={page.currency} seasons={seasons.data} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  description: { color: colors.text, fontSize: 15, lineHeight: 21 },
  host: { color: colors.muted, fontWeight: '700' },
  counts: { flexDirection: 'row', gap: space.md, marginVertical: space.xs },
  count: { flex: 1, gap: 1 },
  number: { color: colors.text, fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'] },
  muted: { color: colors.muted, fontSize: 14 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  flex: { flex: 1 },
});
