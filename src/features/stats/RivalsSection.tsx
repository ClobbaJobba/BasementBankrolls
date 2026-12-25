import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getGuestRivals, getRivals, type RivalRow } from '../../api/stats';
import { formatMoney, moneyTone } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Chips } from '../../ui/Chips';
import { Dropdown } from '../../ui/Dropdown';
import { EmptyState } from '../../ui/EmptyState';
import { SkeletonCard } from '../../ui/Skeleton';
import { colors, radius, space } from '../../ui/theme';
import { gameTypeOptions } from '../filters/logFilters';
import { BANKROLL_PERIODS, bankrollRange, DEFAULT_PERIOD, periodChip, periodLabel, type BankrollPeriod } from './bankrollRange';
import { RIVAL_SORTS, recordText, rivalSortLabel, rivalsFor, type RivalSort } from './rivals';

/** How many rivals show at first, and how many more each "View more" adds. */
const FIRST = 5;
const MORE = 10;
const PERIODS = BANKROLL_PERIODS.filter((p) => p !== 'custom');

/**
 * Players > Compare: everyone you've sat at a table with, counting only the sessions you both
 * played, for the time frame and game type picked here. Two cards up top name who you beat most
 * and who beats you most; then one grouped list, each row with your record, a win bar, sessions
 * together and your net. Tap one for the rivalry screen. The search box above narrows it by name.
 */
export function RivalsSection({ query = '' }: { query?: string }) {
  const [period, setPeriod] = useState<BankrollPeriod>(DEFAULT_PERIOD);
  const [gameKind, setGameKind] = useState<string | null>(null);
  const [sort, setSort] = useState<RivalSort>('played');
  const [shown, setShown] = useState(FIRST);
  // People and guests together. Guests are best-effort, so people still show if that call fails.
  const state = useAsync(async () => {
    const range = bankrollRange(period, new Date());
    const [people, guests] = await Promise.all([getRivals(range, gameKind), getGuestRivals(range, gameKind).catch(() => [])]);
    return [...people, ...guests];
  }, [period, gameKind]);

  const q = query.trim().toLowerCase().replace(/^@/, '');
  const found = (state.data ?? []).filter((r) => !q || r.display_name.toLowerCase().includes(q) || (r.username ?? '').toLowerCase().includes(q));
  const rows = rivalsFor(found, sort);
  const multiCurrency = new Set((state.data ?? []).map((r) => r.currency)).size > 1;
  const best = rivalsFor(found, 'beat')[0];
  const worst = rivalsFor(found, 'lost')[0];

  const open = (r: RivalRow) =>
    router.push({
      pathname: '/rival/[id]',
      params: {
        id: r.user_id,
        ...(r.guest ? { guest: '1' } : {}),
        period,
        ...(gameKind ? { kind: gameKind } : {}),
      },
    });

  return (
    <View style={styles.wrap}>
      <Chips<BankrollPeriod>
        label="Time frame"
        hideLabel
        options={PERIODS}
        value={period}
        onChange={setPeriod}
        format={(p) => periodChip[p]}
        describe={(p) => periodLabel[p]}
        fill
        byText
      />
      <View style={styles.filters}>
        <Dropdown
          label="Game type"
          single
          allLabel="All games"
          emptyText="All games"
          options={gameTypeOptions()}
          selected={gameKind ? [gameKind] : []}
          onChange={(k) => setGameKind(k[0] ?? null)}
        />
        <Dropdown
          label="Sort"
          single
          options={RIVAL_SORTS.map((key) => ({ key, label: rivalSortLabel[key] }))}
          selected={[sort]}
          onChange={(k) => {
            setSort((k[0] as RivalSort | undefined) ?? 'played');
            setShown(FIRST);
          }}
        />
      </View>
      {state.loading && !state.data ? <SkeletonCard /> : null}
      {state.error ? <EmptyState emoji="⚠️" title="Couldn’t load this" text="Switch tabs and come back to try again." /> : null}
      {state.data && found.length === 0 ? <EmptyState emoji="🤝" title={q ? 'Nobody by that name' : 'No one to compare yet'} /> : null}
      {found.length > 0 && (best || worst) ? (
        <View style={styles.cards}>
          {best ? <EdgeCard title="You beat most" r={best} good onPress={() => open(best)} /> : null}
          {worst ? <EdgeCard title="Beats you most" r={worst} onPress={() => open(worst)} /> : null}
        </View>
      ) : null}
      {found.length > 0 && rows.length === 0 ? <EmptyState emoji="🤝" title={sort === 'beat' ? 'No one you’re ahead of yet' : 'No one is ahead of you'} /> : null}
      {rows.length > 0 ? (
        <View style={styles.list}>
          {rows.slice(0, shown).map((r, i) => (
            <RivalItem key={`${r.guest ? 'guest' : 'user'}:${r.user_id}:${r.currency}`} r={r} first={i === 0} showCurrency={multiCurrency} onPress={() => open(r)} />
          ))}
        </View>
      ) : null}
      {rows.length > shown ? (
        <Pressable accessibilityRole="button" onPress={() => setShown((n) => n + MORE)} hitSlop={8} style={styles.more}>
          <Text style={styles.moreText}>View more</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const recordTone = (r: RivalRow) => (r.wins > r.losses ? styles.win : r.wins < r.losses ? styles.loss : null);

/** One of the two cards up top: who you beat most (green) or who beats you most (red), with the record. */
function EdgeCard({ title, r, good, onPress }: { title: string; r: RivalRow; good?: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${r.display_name}, ${recordText(r)}`}
      onPress={onPress}
      style={({ pressed }) => [styles.edge, good ? styles.edgeGood : styles.edgeBad, pressed && styles.pressed]}
    >
      <Text style={styles.edgeTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.edgeWho}>
        <Avatar name={r.display_name} path={r.avatar_url} size={26} />
        <Text style={styles.edgeName} numberOfLines={1}>
          {r.display_name}
        </Text>
      </View>
      <Text style={[styles.edgeRecord, good ? styles.win : styles.loss]}>{recordText(r)}</Text>
    </Pressable>
  );
}

/** Wins, ties and losses as one bar: green, grey, red. */
function WinBar({ r }: { r: RivalRow }) {
  const total = r.wins + r.ties + r.losses;
  if (total === 0) return <View style={styles.bar} />;
  return (
    <View style={styles.bar}>
      <View style={[styles.barPart, { flex: r.wins, backgroundColor: colors.win }]} />
      <View style={[styles.barPart, { flex: r.ties, backgroundColor: colors.muted }]} />
      <View style={[styles.barPart, { flex: r.losses, backgroundColor: colors.loss }]} />
    </View>
  );
}

function RivalItem({ r, first, showCurrency, onPress }: { r: RivalRow; first: boolean; showCurrency: boolean; onPress(): void }) {
  const t = moneyTone(r.my_net_cents);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Rivalry with ${r.display_name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !first && styles.rowLine, pressed && styles.pressed]}
    >
      <Avatar name={r.display_name} path={r.avatar_url} size={40} />
      <View style={styles.mid}>
        <View style={styles.nameLine}>
          <Text style={styles.name} numberOfLines={1}>
            {r.display_name}
          </Text>
          {r.guest ? <Badge title="Guest" tone="muted" /> : null}
        </View>
        <WinBar r={r} />
        <Text style={styles.sub}>{`${r.sessions} together${showCurrency ? ` · ${r.currency}` : ''}`}</Text>
      </View>
      <View style={styles.right}>
        <Text style={[styles.record, recordTone(r)]}>{recordText(r)}</Text>
        <Text style={styles.you}>
          {'You '}
          <Text style={t ? { color: colors[t] } : undefined}>{formatMoney(r.my_net_cents, r.currency, { sign: true })}</Text>
        </Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm + 2 },
  filters: { flexDirection: 'row', gap: space.sm },
  pressed: { opacity: 0.7 },
  win: { color: colors.win },
  loss: { color: colors.loss },
  cards: { flexDirection: 'row', gap: space.sm + 2 },
  edge: { flex: 1, padding: space.md - 4, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, gap: 6 },
  edgeGood: { borderColor: '#2D5A3E' },
  edgeBad: { borderColor: '#5A2D2D' },
  edgeTitle: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  edgeWho: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  edgeName: { color: colors.text, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  edgeRecord: { fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  list: { paddingHorizontal: space.md - 2, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md - 4, paddingVertical: space.sm + 3 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
  mid: { flex: 1, minWidth: 0, gap: 5 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  bar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.border },
  barPart: { height: 6 },
  sub: { color: colors.muted, fontSize: 13, fontVariant: ['tabular-nums'] },
  right: { alignItems: 'flex-end', minWidth: 74 },
  record: { color: colors.text, fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  you: { color: colors.muted, fontSize: 12.5, fontVariant: ['tabular-nums'] },
  chevron: { color: colors.muted, fontSize: 18 },
  more: { alignItems: 'center', paddingVertical: space.sm },
  moreText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
