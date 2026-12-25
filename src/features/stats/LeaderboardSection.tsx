import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getGroupBoard, type Season } from '../../api/groupPage';
import { pickResult, resultViews, type ResultView } from '../../lib/results';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { SkeletonBlock } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { colors } from '../../ui/theme';
import { BoardLine, HiddenPlayers } from '../groups/BoardLine';
import { CardHead } from '../groups/CardHead';
import { currentSeason, nightsText } from '../groups/seasons';
import { PeriodChips, periodSpan, type BoardPeriod } from './PeriodChips';
import { tierLeaderboard, type Tier } from './tiers';
import { viewLabel } from './viewLabel';

/** How many places show at first, and how many more each "View more" adds. */
export const FIRST_PLACES = 10;
const MORE_PLACES = 20;
/** Nights a player needs in the period to get a tier. */
const MIN_NIGHTS = 2;

/**
 * A group's leaderboard. It starts on the season that's on now, or all time (`PeriodChips`).
 * With more than one game type there's a switch between them. Members with enough nights get
 * their tier's emoji beside them. People outside a public group see players with private stats listed
 * apart, and only the top places when a single private player could be worked out from the rest.
 */
export function LeaderboardSection({
  groupId,
  currency,
  seasons,
  myId,
  tiers,
  version,
}: {
  groupId: string;
  currency: string;
  seasons: Season[];
  myId?: string;
  /** The group's tier names and emoji, best first. Left out, no tiers show. */
  tiers?: readonly Tier[];
  /** Change this (e.g. the number of finished sessions) to reload. */
  version?: number;
}) {
  const [now] = useState(() => new Date());
  const [period, setPeriod] = useState<BoardPeriod>(() => {
    const on = currentSeason(seasons, now);
    return on ? { kind: 'season', season: on } : { kind: 'all' };
  });
  const [view, setView] = useState<ResultView>('combined');
  const [shownCount, setShownCount] = useState(FIRST_PLACES);
  const span = periodSpan(period, now);
  const state = useAsync(() => getGroupBoard(groupId, span), [groupId, span.from, span.to, version]);

  function choose(p: BoardPeriod) {
    setPeriod(p);
    setShownCount(FIRST_PLACES);
  }

  const board = state.data;
  // In a discreet group you may only have places, or just your own row: no games or tiers to work out.
  const full = !board || board.view === 'full';
  const views = full ? resultViews((board?.rows ?? []).map((r) => r.results)) : [];
  const shown = views.includes(view) ? view : 'combined';
  // Combined comes ranked; one game is ranked here, and leaves out anyone who hasn't played it.
  const rows = (board?.rows ?? [])
    .filter((r) => shown === 'combined' || r.results[shown] !== undefined)
    .map((r) => ({ row: r, cents: shown === 'combined' ? r.cents : pickResult(r.results, shown) }))
    .sort((a, b) => (shown === 'combined' ? 0 : (b.cents ?? 0) - (a.cents ?? 0)));
  const placed = rows.map((r) => ({ ...r, place: shown === 'combined' ? r.row.place : rows.filter((o) => (o.cents ?? 0) > (r.cents ?? 0)).length + 1 }));
  const entries = rows.map((r) => ({ userId: r.row.who, displayName: r.row.name, sessionsPlayed: r.row.nights, byGame: r.row.results }));
  const tierOf = new Map(tiers && full ? tierLeaderboard(entries, shown, MIN_NIGHTS).ranked.map((t) => [t.entry.userId, tiers[t.tier]]) : []);

  return (
    <>
      <Card>
        <CardHead title="Leaderboard" right={board && board.nights > 0 ? nightsText(board.nights) : null} />
        <PeriodChips groupId={groupId} seasons={seasons} period={period} now={now} onChange={choose} />
        {views.length > 2 ? <Chips label="Show" hideLabel options={views} value={shown} onChange={setView} format={viewLabel} /> : null}
        {state.error ? <ErrorView onRetry={state.reload} /> : null}
        {!board && !state.error ? <SkeletonBlock width="100%" height={150} /> : null}
        {board && board.nights === 0 ? <Text style={styles.note}>No finished nights in this period yet.</Text> : null}
        {placed.length > 0 ? (
          <View>
            {placed.slice(0, shownCount).map(({ row, cents, place }, i) => (
              <BoardLine
                key={row.who}
                row={row}
                place={place}
                cents={cents}
                currency={currency}
                isMe={!!myId && row.userId === myId}
                showMove={shown === 'combined'}
                tier={tierOf.get(row.who)}
                first={i === 0}
              />
            ))}
          </View>
        ) : null}
        {board && !full && board.rows.length > 0 ? (
          <Text style={styles.note}>
            {board.view === 'ranks' ? "This group keeps everyone's amounts private, so you see places and your own result." : "This group keeps everyone's numbers private, so you only see your own."}
          </Text>
        ) : null}
        {board?.topOnly ? <Text style={styles.note}>Only the top places show here, because one player keeps their stats private.</Text> : null}
      </Card>
      {placed.length > shownCount ? <Button title="+ View more" variant="secondary" onPress={() => setShownCount((n) => n + MORE_PLACES)} /> : null}
      {board && board.hidden.length > 0 ? (
        <Card>
          <CardHead title="Private stats" />
          <View>
            <HiddenPlayers players={board.hidden} />
          </View>
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  note: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
});
