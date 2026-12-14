import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getGroupLeaderboard } from '../../api/stats';
import { formatMoney, moneyTone } from '../../lib/money';
import { resultViews, pickResult, type ResultView } from '../../lib/results';
import type { DateWindow } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { ErrorView } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { pivotLeaderboard, sortLeaderboard } from './leaderboard';
import { viewLabel } from './viewLabel';

export type LeaderboardPeriod = 'week' | 'month' | 'year' | 'all';
const PERIODS: readonly LeaderboardPeriod[] = ['week', 'month', 'year', 'all'];
const periodName: Record<LeaderboardPeriod, string> = { week: 'Weekly', month: 'Monthly', year: 'Yearly', all: 'All time' };

/** How many places show at first, and how many more each "View more" adds. */
export const FIRST_PLACES = 5;
const MORE_PLACES = 10;

/** Weekly is the past 7 days, Monthly the past month, Yearly the past year, up to now. */
export function leaderboardWindow(period: LeaderboardPeriod, now: Date): DateWindow {
  if (period === 'all') return { from: null, to: null };
  const from = new Date(now);
  if (period === 'week') from.setDate(from.getDate() - 7);
  else if (period === 'month') from.setMonth(from.getMonth() - 1);
  else from.setFullYear(from.getFullYear() - 1);
  return { from, to: null };
}

/** A group's leaderboard: Weekly / Monthly / Yearly / All time, a Poker / Flips / Combined switch, top 5 then View more. */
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
          {sorted.slice(0, shownCount).map((e, i) => {
            const cents = pickResult(e.byGame, shown);
            const tone = moneyTone(cents);
            return (
              <View key={e.userId ?? `deleted:${e.displayName}`} style={styles.row}>
                <View style={styles.who}>
                  <Text style={styles.name}>{`${i + 1}. ${e.displayName}`}</Text>
                  <Text style={styles.sub}>{`${e.sessionsPlayed} ${e.sessionsPlayed === 1 ? 'session' : 'sessions'}`}</Text>
                </View>
                <Text style={[styles.money, tone && { color: colors[tone] }]}>{formatMoney(cents, currency, { sign: true })}</Text>
              </View>
            );
          })}
        </Card>
      ) : null}
      {sorted.length > shownCount ? (
        <Button title="+ View more" variant="secondary" onPress={() => setShownCount((n) => n + MORE_PLACES)} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // The amount sits just right of the name, as in the sketch, rather than at the far edge.
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  who: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 17, fontWeight: '600' },
  sub: { color: colors.muted, fontSize: 14 },
  money: { color: colors.text, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
