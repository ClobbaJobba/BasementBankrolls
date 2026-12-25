import { Alert, StyleSheet, Text, View } from 'react-native';

import { formatMoney, moneyTone } from '../../lib/money';
import { IconButton } from '../../ui/IconButton';
import { colors, radius, space } from '../../ui/theme';
import type { StatsSummary } from './statsSummary';
import { viewLabel } from './viewLabel';

/**
 * Every number we keep in one currency, the same card on a profile and on You > Advanced: the net
 * big (and per game type, with `byGame`), then each stat on a scoreboard with an (i) that explains it.
 */
export function AllStatsCard({ s, byGame = {}, showCurrency }: { s: StatsSummary; byGame?: Record<string, number>; showCurrency: boolean }) {
  const money = (c: number, sign = false) => formatMoney(c, s.currency, { sign });
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const games = Object.entries(byGame);
  const items: { label: string; value: string; cents?: number | null; info: string }[] = [
    { label: 'Total logged', value: money(s.stakeCents), info: 'Everything put in: all the buy-ins and flip prices added up.' },
    { label: 'Sessions played', value: String(s.sessions), info: 'How many finished sessions count here. A session with more than one game type counts once.' },
    { label: 'Average buy-in', value: money(s.averageStakeCents), info: 'What goes in per session on average: the total logged, divided by the sessions played.' },
    {
      label: 'Hourly rate',
      value: s.hourlyCents === null ? '–' : `${money(s.hourlyCents, true)}/hr`,
      cents: s.hourlyCents,
      info: 'The net result divided by the hours played. Only sessions with a real start and end time count, so logs without times are left out.',
    },
    { label: 'Win rate', value: `${Math.round(s.winRate * 100)}%`, info: 'The share of sessions finished up. Breaking even doesn’t count as a win.' },
    { label: 'Biggest win', value: s.biggestWinCents === null ? '–' : money(s.biggestWinCents, true), cents: s.biggestWinCents, info: 'The best result in a single session.' },
    { label: 'Biggest loss', value: s.biggestLossCents === null ? '–' : money(s.biggestLossCents, true), cents: s.biggestLossCents, info: 'The worst result in a single session.' },
    {
      label: 'Longest win streak',
      value: count(s.longestWinStreak, 'session', 'sessions'),
      info: 'The most sessions in a row finished up, in the order they ended. A loss or breaking even ends the streak.',
    },
    {
      label: 'Longest loss streak',
      value: count(s.longestLossStreak, 'session', 'sessions'),
      info: 'The most sessions in a row finished down, in the order they ended. A win or breaking even ends the streak.',
    },
    {
      label: 'Comeback rate',
      value: s.comebackRate === null ? '–' : `${Math.round(s.comebackRate * 100)}%`,
      info:
        'How often a rebuy still ends in a win: of the sessions with at least one rebuy, the share finished up. ' +
        (s.rebuySessions ? `Here that’s ${s.comebacks} of ${s.rebuySessions}.` : 'It shows once there’s a session with a rebuy.'),
    },
    {
      label: 'Most rebuys in a session',
      value: count(s.mostRebuys, 'rebuy', 'rebuys'),
      info: 'The most times bought in again in one session. The first buy-in isn’t a rebuy, so three buy-ins is two rebuys. Flips have no rebuys.',
    },
  ];
  const tone = (c: number | null | undefined) => {
    const t = c === undefined || c === null ? undefined : moneyTone(c);
    return t ? { color: colors[t] } : undefined;
  };
  return (
    <View style={styles.card}>
      <Text style={styles.head}>{showCurrency ? `Net profit · ${s.currency}` : 'Net profit'}</Text>
      <Text style={[styles.net, tone(s.netCents)]}>{money(s.netCents, true)}</Text>
      {games.length > 1 ? <Text style={styles.label}>{games.map(([k, c]) => `${viewLabel(k)} ${money(c, true)}`).join(' · ')}</Text> : null}
      <View style={styles.board}>
        {items.map((i, n) => (
          <View key={i.label} style={[styles.stat, n > 0 && styles.divider]}>
            <View style={styles.name}>
              <Text style={styles.label}>{i.label}</Text>
              <IconButton symbol="info.circle" fallback="ⓘ" label={`About ${i.label}`} size={15} tint={colors.muted} onPress={() => Alert.alert(i.label, i.info)} />
            </View>
            <Text style={[styles.value, tone(i.cents)]}>{i.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.md, gap: space.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  head: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  net: { color: colors.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  board: { borderRadius: radius.sm, backgroundColor: colors.background, paddingHorizontal: space.sm + 2, paddingVertical: space.xs, marginTop: space.xs },
  stat: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  name: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  label: { color: colors.text, fontSize: 15 },
  value: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
