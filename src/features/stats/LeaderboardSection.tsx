import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getGroupLeaderboard } from '../../api/stats';
import { formatMoney, moneyTone } from '../../lib/money';
import { resultViews, pickResult, type ResultView } from '../../lib/results';
import type { DateWindow } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { openProfile } from '../../ui/ProfileLink';
import { ErrorView } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { pivotLeaderboard, sortLeaderboard, type LeaderboardEntry } from './leaderboard';
import { TIERS, tierLeaderboard, type TierIndex } from './tiers';
import { viewLabel } from './viewLabel';

export type LeaderboardPeriod = 'week' | 'month' | 'year' | 'all';
const PERIODS: readonly LeaderboardPeriod[] = ['week', 'month', 'year', 'all'];
const periodName: Record<LeaderboardPeriod, string> = { week: 'Weekly', month: 'Monthly', year: 'Yearly', all: 'All time' };

/** How many places show at first, and how many more each "View more" adds. */
export const FIRST_PLACES = 5;
const MORE_PLACES = 10;

/** Sessions a player needs in the period to get a tier. A week is often one night, so Weekly needs just 1. */
export function minSessionsToRank(period: LeaderboardPeriod): number {
  return period === 'week' ? 1 : 2;
}

/** Weekly is the past 7 days, Monthly the past month, Yearly the past year, up to now. */
export function leaderboardWindow(period: LeaderboardPeriod, now: Date): DateWindow {
  if (period === 'all') return { from: null, to: null };
  const from = new Date(now);
  if (period === 'week') from.setDate(from.getDate() - 7);
  else if (period === 'month') from.setMonth(from.getMonth() - 1);
  else from.setFullYear(from.getFullYear() - 1);
  return { from, to: null };
}

/**
 * A group's leaderboard: Weekly / Monthly / Yearly / All time, a game type / Combined switch, top 5 then View more.
 * With 3 or more ranked players, each gets a tier (Shark down to ATM) by fifths; players who haven't
 * played enough in the period are listed under "Not ranked yet".
 */
export function LeaderboardSection({
  groupId,
  currency,
  version,
}: {
  groupId: string;
  currency: string;
  /** Change this (e.g. the number of finished sessions) to reload. */
  version?: number;
}) {
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const [view, setView] = useState<ResultView>('combined');
  const [shownCount, setShownCount] = useState(FIRST_PLACES);
  const state = useAsync(
    async () => pivotLeaderboard(await getGroupLeaderboard(groupId, leaderboardWindow(period, new Date()))),
    [groupId, period, version],
  );

  const entries = state.data ?? [];
  const views = resultViews(entries.map((e) => e.byGame));
  const shown = views.includes(view) ? view : 'combined';
  const sorted = sortLeaderboard(entries, shown);
  const { ranked, notRanked } = tierLeaderboard(sorted, shown, minSessionsToRank(period));
  const tiered = ranked.length > 0;
  // With tiers on, ranked players come first and are numbered; the rest follow without a place.
  const rows: { entry: LeaderboardEntry; place: number | null; tier: TierIndex | null }[] = tiered
    ? [
        ...ranked.map((r, i) => ({ entry: r.entry, place: i + 1, tier: r.tier })),
        ...notRanked.map((entry) => ({ entry, place: null, tier: null })),
      ]
    : sorted.map((entry, i) => ({ entry, place: i + 1, tier: null }));

  return (
    <>
      <SectionTitle>Leaderboard</SectionTitle>
      <Chips
        label="Time period"
        options={PERIODS}
        value={period}
        onChange={(p) => {
          setPeriod(p);
          setShownCount(FIRST_PLACES);
        }}
        format={(p) => periodName[p]}
        fill
      />
      {views.length > 2 ? <Chips label="Show" options={views} value={shown} onChange={setView} format={viewLabel} /> : null}
      {state.error ? <ErrorView onRetry={state.reload} /> : null}
      {state.data && entries.length === 0 ? <Body muted>No finished sessions in this period yet.</Body> : null}
      {entries.length > 0 ? (
        <Card>
          {rows.slice(0, shownCount).map((row, i) => {
            const cents = pickResult(row.entry.byGame, shown);
            const prev = i > 0 ? rows[i - 1] : null;
            const startsNotRanked = tiered && row.tier === null && (!prev || prev.tier !== null);
            const newTier = tiered && prev && prev.tier !== null && row.tier !== null && prev.tier !== row.tier;
            return (
              <View key={row.entry.userId ?? `deleted:${row.entry.displayName}`} style={styles.rowGroup}>
                {newTier ? <View style={styles.divider} testID="tier-divider" /> : null}
                {startsNotRanked ? <Text style={styles.notRanked}>Not ranked yet</Text> : null}
                <PlayerRow
                  entry={row.entry}
                  place={row.place}
                  tier={row.tier}
                  cents={cents}
                  currency={currency}
                />
              </View>
            );
          })}
        </Card>
      ) : null}
      {rows.length > shownCount ? (
        <Button title="+ View more" variant="secondary" onPress={() => setShownCount((n) => n + MORE_PLACES)} />
      ) : null}
    </>
  );
}

function PlayerRow({
  entry,
  place,
  tier,
  cents,
  currency,
}: {
  entry: LeaderboardEntry;
  place: number | null;
  tier: TierIndex | null;
  cents: number;
  currency: string;
}) {
  const tone = moneyTone(cents);
  const sessions = `${entry.sessionsPlayed} ${entry.sessionsPlayed === 1 ? 'session' : 'sessions'}`;
  const sub = tier === null ? sessions : `${TIERS[tier].badge} ${TIERS[tier].name} · ${sessions}`;
  const body = (
    <>
      <View style={styles.who}>
        <Text style={styles.name} numberOfLines={1}>
          {place === null ? entry.displayName : `${place}. ${entry.displayName}`}
        </Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      <Text style={[styles.money, tone && { color: colors[tone] }]}>{formatMoney(cents, currency, { sign: true })}</Text>
    </>
  );
  // Tapping a player opens their profile (a deleted account has none).
  if (!entry.userId) return <View style={styles.row}>{body}</View>;
  const userId = entry.userId;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${entry.displayName}'s profile`}
      onPress={() => openProfile(userId)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rowGroup: { gap: space.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  notRanked: { color: colors.muted, fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  // The amount sits just right of the name, as in the sketch, rather than at the far edge.
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pressed: { opacity: 0.6 },
  who: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 17, fontWeight: '600' },
  sub: { color: colors.muted, fontSize: 14 },
  money: { color: colors.text, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
