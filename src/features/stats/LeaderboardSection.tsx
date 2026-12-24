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
import { SkeletonCard } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { pivotLeaderboard, sortLeaderboard, type LeaderboardEntry } from './leaderboard';
import { DEFAULT_TIERS, tierLeaderboard, type Tier, type TierIndex } from './tiers';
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

type LeaderboardRow = { entry: LeaderboardEntry; place: number | null; tier: TierIndex | null };

/**
 * Groups the rows on screen into cards: one per tier, then "Not ranked yet". Without tiers,
 * everyone is in one card with no heading.
 */
export function leaderboardSections(
  rows: LeaderboardRow[],
  tiered: boolean,
  tiers: readonly Tier[],
): { key: string; title: string | null; rows: LeaderboardRow[] }[] {
  if (!tiered) return rows.length > 0 ? [{ key: 'all', title: null, rows }] : [];
  const sections: { key: string; title: string | null; rows: LeaderboardRow[] }[] = [];
  for (const row of rows) {
    const key = row.tier === null ? 'not-ranked' : `tier-${row.tier}`;
    const last = sections[sections.length - 1];
    if (last?.key === key) last.rows.push(row);
    else {
      const title = row.tier === null ? 'Not ranked yet' : `${tiers[row.tier].badge} ${tiers[row.tier].name}`;
      sections.push({ key, title, rows: [row] });
    }
  }
  return sections;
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
 * With 3 or more ranked players, each gets a tier (Shark down to Rebuilding by default, or the group's own
 * names) by fifths, and each tier is its own card; players who haven't played enough in the period
 * are listed in a "Not ranked yet" card.
 */
export function LeaderboardSection({
  groupId,
  currency,
  version,
  tiers = DEFAULT_TIERS,
  hideTitle,
}: {
  groupId: string;
  currency: string;
  /** The group's tier names and emoji, best first. */
  tiers?: readonly Tier[];
  /** Change this (e.g. the number of finished sessions) to reload. */
  version?: number;
  /** Leave off the "Leaderboard" heading (the group page's tab already says it). */
  hideTitle?: boolean;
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
  const rows: LeaderboardRow[] = tiered
    ? [
        ...ranked.map((r, i) => ({ entry: r.entry, place: i + 1, tier: r.tier })),
        ...notRanked.map((entry) => ({ entry, place: null, tier: null })),
      ]
    : sorted.map((entry, i) => ({ entry, place: i + 1, tier: null }));
  const sections = leaderboardSections(rows.slice(0, shownCount), tiered, tiers);

  return (
    <>
      {hideTitle ? null : <SectionTitle>Leaderboard</SectionTitle>}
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
      {!state.data && !state.error ? <SkeletonCard lines={3} block={0} /> : null}
      {state.data && entries.length === 0 ? <Body muted>No finished sessions in this period yet.</Body> : null}
      {sections.map((section) => (
        <Card key={section.key}>
          {section.title ? (
            <View style={styles.tierHeader}>
              <Text style={styles.tierTitle} accessibilityRole="header">
                {section.title}
              </Text>
            </View>
          ) : null}
          {section.rows.map((row) => (
            <PlayerRow
              key={row.entry.userId ?? `deleted:${row.entry.displayName}`}
              entry={row.entry}
              place={row.place}
              cents={pickResult(row.entry.byGame, shown)}
              currency={currency}
            />
          ))}
        </Card>
      ))}
      {rows.length > shownCount ? (
        <Button title="+ View more" variant="secondary" onPress={() => setShownCount((n) => n + MORE_PLACES)} />
      ) : null}
    </>
  );
}

function PlayerRow({
  entry,
  place,
  cents,
  currency,
}: {
  entry: LeaderboardEntry;
  place: number | null;
  cents: number;
  currency: string;
}) {
  const tone = moneyTone(cents);
  const sub = `${entry.sessionsPlayed} ${entry.sessionsPlayed === 1 ? 'session' : 'sessions'}`;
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
  // Each tier is its own card, headed by its emoji and name with a rule underneath.
  tierHeader: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, paddingBottom: space.sm },
  tierTitle: { color: colors.accent, fontSize: 14, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  // The amount sits just right of the name, as in the sketch, rather than at the far edge.
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pressed: { opacity: 0.6 },
  who: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 17, fontWeight: '600' },
  sub: { color: colors.muted, fontSize: 14 },
  money: { color: colors.text, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
