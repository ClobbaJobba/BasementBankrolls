import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getGuestRivals, getRivals, type RivalRow } from '../../api/stats';
import { formatMoney, moneyTone } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Chips } from '../../ui/Chips';
import { Dropdown } from '../../ui/Dropdown';
import { colors, radius, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { gameTypeOptions } from '../filters/logFilters';
import { BANKROLL_PERIODS, bankrollRange, DEFAULT_PERIOD, periodChip, periodLabel, type BankrollPeriod } from './bankrollRange';
import { RIVAL_SORTS, recordText, rivalSortLabel, rivalsFor, type RivalSort } from './rivals';

/** How many rivals show at first, and how many more each "View more" adds. */
const FIRST = 5;
const MORE = 10;
const PERIODS = BANKROLL_PERIODS.filter((p) => p !== 'custom');

/**
 * Players > Rivals: everyone you've sat at a table with, counting only the sessions you both
 * played, for the time frame and game type picked here. Tap one for the rivalry screen. The
 * search box above narrows it by name (`query`).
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
      <Body muted>Only the sessions you both played. Poker money doesn’t go player to player, so this is who does better when you’re both at the table.</Body>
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
          allLabel="All game types"
          emptyText="All game types"
          options={gameTypeOptions()}
          selected={gameKind ? [gameKind] : []}
          onChange={(k) => setGameKind(k[0] ?? null)}
        />
      </View>
      <Chips<RivalSort>
        label="Sort rivals"
        options={RIVAL_SORTS}
        value={sort}
        onChange={(s) => {
          setSort(s);
          setShown(FIRST);
        }}
        format={(s) => rivalSortLabel[s]}
        fill
      />
      {state.error ? <Body muted>Couldn’t load your rivals. Switch tabs and come back to try again.</Body> : null}
      {state.data && state.data.length === 0 ? <Body muted>Nobody else played a session with you in this time frame.</Body> : null}
      {state.data && state.data.length > 0 && found.length === 0 ? <Body muted>Nobody here matches.</Body> : null}
      {found.length > 0 && rows.length === 0 ? (
        <Body muted>{sort === 'beat' ? 'You haven’t got the better of anyone yet in this time frame.' : 'Nobody has the better of you in this time frame.'}</Body>
      ) : null}
      {rows.slice(0, shown).map((r) => (
        <RivalItem key={`${r.guest ? 'guest' : 'user'}:${r.user_id}:${r.currency}`} r={r} showCurrency={multiCurrency} onPress={() => open(r)} />
      ))}
      {rows.length > shown ? <Button title="View more" variant="secondary" onPress={() => setShown((n) => n + MORE)} /> : null}
    </View>
  );
}

function RivalItem({ r, showCurrency, onPress }: { r: RivalRow; showCurrency: boolean; onPress(): void }) {
  const money = (c: number) => formatMoney(c, r.currency, { sign: true });
  const tone = (c: number) => {
    const t = moneyTone(c);
    return t ? { color: colors[t] } : undefined;
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Rivalry with ${r.display_name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Avatar name={r.display_name} path={r.avatar_url} size={40} />
      <View style={styles.names}>
        <View style={styles.nameLine}>
          <Text style={styles.name} numberOfLines={1}>
            {r.display_name}
          </Text>
          {r.guest ? <Badge title="Guest" tone="muted" /> : null}
        </View>
        <Text style={styles.sub}>
          {`${recordText(r)} · ${r.sessions} ${r.sessions === 1 ? 'session' : 'sessions'}${showCurrency ? ` · ${r.currency}` : ''}`}
        </Text>
      </View>
      <View style={styles.nets}>
        <Text style={[styles.net, tone(r.my_net_cents)]}>{`You ${money(r.my_net_cents)}`}</Text>
        <Text style={[styles.theirNet, tone(r.their_net_cents)]}>{`Them ${money(r.their_net_cents)}`}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  filters: { flexDirection: 'row' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: { opacity: 0.8 },
  names: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 17, fontWeight: '600', flexShrink: 1 },
  sub: { color: colors.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
  nets: { alignItems: 'flex-end', gap: 2 },
  net: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  theirNet: { color: colors.text, fontSize: 13, fontVariant: ['tabular-nums'] },
});
