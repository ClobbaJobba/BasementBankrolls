import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { listGroupMembers, listMyGroups } from '../../api/groups';
import { listFriends } from '../../api/people';
import { getBankrollSeries, getGroupBankrollSeries, getMyResults } from '../../api/stats';
import { formatMoney, moneyTone } from '../../lib/money';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Chips } from '../../ui/Chips';
import { Dropdown } from '../../ui/Dropdown';
import { IconButton } from '../../ui/IconButton';
import { Screen } from '../../ui/Screen';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { SkeletonCard } from '../../ui/Skeleton';
import { colors, radius, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { gameTypeOptions, matchesFilters, PERSONAL, sourceOptions } from '../filters/logFilters';
import { BankrollGraphCard } from './BankrollGraphCard';
import {
  buildLines,
  currenciesIn,
  friendPeople,
  graphDomain,
  graphTitle,
  groupPeople,
  MAX_FRIENDS,
  ME,
  shortDate,
  slotStyle,
  toggleFriend,
  type ComparedFriend,
} from './bankrollGraph';
import { BANKROLL_PERIODS, bankrollRange, DEFAULT_PERIOD, periodChip, periodLabel, startOfDay, type BankrollPeriod } from './bankrollRange';
import { PlayerPicker } from './PlayerPicker';
import { RivalsSection } from './RivalsSection';
import { HeroCard, UnlockTrends } from './HeroCard';
import { summarize, type StatsSummary } from './statsSummary';

export type StatsTab = 'overview' | 'graphs' | 'advanced' | 'rivals';
const TABS: readonly StatsTab[] = ['overview', 'graphs', 'advanced', 'rivals'];
const tabLabel: Record<StatsTab, string> = { overview: 'Overview', graphs: 'Graphs', advanced: 'Advanced', rivals: 'Rivals' };

/**
 * The Stats tab. One compact bar is pinned at the top: game type, which logs (all, personal or
 * one group) and the time frame (7D, 30D, 90D, YTD, All, Custom). Under it, tabs:
 * - Overview: your net big, a sparkline of your running total, and sessions, win rate and hourly.
 * - Graphs: your running bankroll. The Compare line adds up to 10 friends, or one group (everyone
 *   in it, with a Players menu to take people off). The Logs pick narrows the lines unless a group
 *   is being compared. Dragging across it locks onto each logged session. Share sits in its corner.
 * - Advanced: average buy-in, win rate, streaks, comeback rate and more, each with an (i).
 * - Rivals: everyone you've played with, counting only shared sessions (time frame and game type).
 */
export function StatsScreen() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<StatsTab>('overview');
  const [period, setPeriod] = useState<BankrollPeriod>(DEFAULT_PERIOD);
  const [customFrom, setCustomFrom] = useState(() => {
    const d = startOfDay(new Date());
    d.setMonth(d.getMonth() - 1);
    return d;
  });
  const [customTo, setCustomTo] = useState(() => startOfDay(new Date()));
  const range = bankrollRange(period, new Date(), { from: customFrom, to: customTo });
  // Re-query when the period or the custom days change (not on every render's new "now").
  const key = period === 'custom' ? `${customFrom.toISOString()}|${customTo.toISOString()}` : period;

  const [gameKind, setGameKind] = useState<string | null>(null);
  // Which logs: null for all of them, PERSONAL, or one group's id.
  const [source, setSource] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [compared, setCompared] = useState<ComparedFriend[]>([]);
  const [graphGroup, setGraphGroup] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [playersOpen, setPlayersOpen] = useState(false);
  const [currencyPick, setCurrencyPick] = useState<string | null>(null);

  const results = useAsync(() => getMyResults(range), [key]);
  const friends = useAsync(listFriends, []);
  const groups = useAsync(listMyGroups, []);
  // The graph compares you with friends, or with everyone in one group (picked on the Compare line).
  const groupId = graphGroup;
  const friendIds = groupId ? [] : compared.map((f) => f.id);
  // Pictures and usernames for the group's Players menu.
  const members = useAsync(() => (groupId ? listGroupMembers(groupId) : Promise.resolve([])), [groupId]);
  const series = useAsync(
    () => (groupId ? getGroupBankrollSeries(groupId, range, gameKind) : getBankrollSeries(friendIds, range, gameKind)),
    [key, groupId, friendIds.join(','), gameKind],
  );

  useFocusEffect(
    useCallback(() => {
      void results.reload();
      void series.reload();
      void friends.reload();
      void groups.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const groupList = groups.data ?? [];
  const sources = source ? [source] : [];
  const summaries = summarize((results.data ?? []).filter((r) => matchesFilters(r, { gameKinds: gameKind ? [gameKind] : [], sources })));
  const sourceText = source === PERSONAL ? 'Personal logs' : (groupList.find((g) => g.id === source)?.name ?? '');
  const graphGroupName = groupList.find((g) => g.id === graphGroup)?.name ?? '';
  const onGraphGroup = (next: string | null) => {
    if (next !== graphGroup) setHidden(new Set());
    if (next) setCompared([]);
    setGraphGroup(next);
  };

  // The graph: one currency at a time, over the time frame (All time: from your first session).
  // A group's graph is already just that group. Otherwise the Logs pick narrows everyone's lines.
  const rows = (series.data ?? []).filter(
    (r) => groupId || !source || (source === PERSONAL ? r.is_personal : !r.is_personal && r.group_id === source),
  );
  const currencies = currenciesIn(rows);
  const currency = currencyPick && currencies.includes(currencyPick) ? currencyPick : currencies[0];
  const firstEnded = rows.reduce<string | undefined>((min, r) => (!min || r.ended_at < min ? r.ended_at : min), undefined);
  const { start, end } = graphDomain(range, firstEnded);
  const others = groupId ? groupPeople(rows) : friendPeople(compared);
  const people = [ME, ...others.filter((p) => !hidden.has(p.key))];
  const lines = currency ? buildLines(rows, people, currency, { start, end }) : [];
  const memberInfo = new Map((members.data ?? []).map((m) => [m.userId, m]));
  const groupPlayers = groupId
    ? others.map((p) => ({ key: p.key, name: p.name, username: memberInfo.get(p.key)?.username, avatarPath: memberInfo.get(p.key)?.avatarUrl, color: p.color }))
    : [];
  const friendPlayers = (friends.data ?? []).map((f) => {
    const pick = compared.find((c) => c.id === f.id);
    return { key: f.id, name: f.displayName, username: f.username, avatarPath: f.avatarPath, color: pick ? slotStyle(pick.slot).color : undefined };
  });
  const kindText = gameKind ? (gameTypeOptions().find((o) => o.key === gameKind)?.label ?? '') : 'All game types';
  const periodText =
    period === 'custom'
      ? `${shortDate(start, true)} – ${shortDate(end - 1, true)}`
      : period === 'all'
        ? 'All time'
        : `${periodLabel[period]} (since ${shortDate(start, true)})`;
  const myName = profile?.display_name ?? 'You';

  const header = (
    <View style={styles.bar}>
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
        <Dropdown
          label="Logs"
          title="Which logs"
          single
          allLabel="All logs"
          emptyText="All logs"
          options={sourceOptions(groupList)}
          selected={sources}
          onChange={(k) => setSource(k[0] ?? null)}
        />
      </View>
      <Chips<BankrollPeriod>
        label="Time frame"
        hideLabel
        options={BANKROLL_PERIODS}
        value={period}
        onChange={setPeriod}
        format={(p) => periodChip[p]}
        describe={(p) => periodLabel[p]}
        fill
        byText
      />
      {period === 'custom' ? (
        <View style={styles.dates}>
          <View style={styles.date}>
            <Text style={styles.dateLabel}>From</Text>
            <DateTimePicker
              value={customFrom}
              mode="date"
              display="compact"
              maximumDate={customTo}
              onChange={(_e, d) => d && setCustomFrom(startOfDay(d))}
              accessibilityLabel="From date"
            />
          </View>
          <View style={styles.date}>
            <Text style={styles.dateLabel}>To</Text>
            <DateTimePicker
              value={customTo}
              mode="date"
              display="compact"
              minimumDate={customFrom}
              maximumDate={new Date()}
              onChange={(_e, d) => d && setCustomTo(startOfDay(d))}
              accessibilityLabel="To date"
            />
          </View>
        </View>
      ) : null}
      <SegmentedTabs<StatsTab> label="Stats sections" tabs={TABS} value={tab} onChange={setTab} format={(t) => tabLabel[t]} />
    </View>
  );

  const loadError = results.error ? <Body muted>Couldn’t load your results. Switch tabs and come back to try again.</Body> : null;
  const nothing = results.data && summaries.length === 0 ? <Body muted>Nothing in this time frame.</Body> : null;
  // Placeholder shapes the size of the real cards, until the first answer comes back.
  const loadingResults = !results.data && !results.error;
  const heroWho = {
    name: myName,
    avatarPath: profile?.avatar_url,
    badge: period === 'custom' ? periodText : periodLabel[period],
    detail: [kindText, sourceText || 'All logs'].join(' · '),
  };

  return (
    <Screen scroll header={header}>
      {tab === 'overview' ? (
        <>
          {loadError}
          {loadingResults ? <SkeletonCard lines={3} /> : null}
          {results.data && summaries.length === 0 ? <UnlockTrends /> : null}
          {summaries.map((s) => (
            <HeroCard key={s.currency} s={s} who={heroWho} />
          ))}
        </>
      ) : null}

      {tab === 'advanced' ? (
        <>
          {loadError}
          {loadingResults ? <SkeletonCard lines={6} block={0} /> : null}
          {nothing}
          {summaries.map((s) => (
            <AdvancedStats key={s.currency} s={s} showCurrency={summaries.length > 1} />
          ))}
        </>
      ) : null}

      {tab === 'graphs' ? (
        <>
          <View style={styles.filters}>
            <Text style={styles.filterLabel}>Compare:</Text>
            <PlayerPicker
              label="Friends"
              title="Compare with friends"
              players={friendPlayers}
              selected={compared.map((f) => f.id)}
              onToggle={(id) => {
                const f = friends.data?.find((x) => x.id === id);
                if (!f) return;
                // Friends and a group don't mix: picking a friend takes the group off.
                onGraphGroup(null);
                setCompared((current) => toggleFriend(current, { id: f.id, name: f.displayName }));
              }}
              max={MAX_FRIENDS}
              emptyText="Friends are people you follow who follow you back. Find them on the Players tab."
              open={pickerOpen}
              onOpenChange={setPickerOpen}
            />
            <Dropdown
              label="Group"
              title="Compare with a group"
              single
              allLabel="No group"
              emptyText="Pick group"
              options={groupList.map((g) => ({ key: g.id, label: g.name, hint: 'Everyone in the group' }))}
              selected={graphGroup ? [graphGroup] : []}
              onChange={(k) => onGraphGroup(k[0] ?? null)}
            />
          </View>
          {groupId ? (
            <View style={styles.filters}>
              <Text style={styles.filterLabel}>Players:</Text>
              <PlayerPicker
                label="Players"
                title="Players on the graph"
                players={groupPlayers}
                selected={groupPlayers.filter((p) => !hidden.has(p.key)).map((p) => p.key)}
                onToggle={(k) =>
                  setHidden((h) => {
                    const next = new Set(h);
                    if (next.has(k)) next.delete(k);
                    else next.add(k);
                    return next;
                  })
                }
                onSelectAll={() => setHidden(new Set())}
                emptyText="Nobody else has played in this group in this time frame."
                open={playersOpen}
                onOpenChange={setPlayersOpen}
              />
            </View>
          ) : null}
          {!series.data && !series.error ? <SkeletonCard lines={2} block={200} /> : null}
          {series.data && rows.length === 0 ? <Body muted>No finished sessions in this time frame.</Body> : null}
          {series.error ? <Body muted>Couldn’t load the graph. Switch tabs and come back to try again.</Body> : null}
          {currencies.length > 1 ? <Chips<string> label="Currency" options={currencies} value={currency ?? ''} onChange={setCurrencyPick} /> : null}
          {currency ? (
            <BankrollGraphCard
              lines={lines}
              currency={currency}
              start={start}
              end={end}
              title={graphTitle(
                groupId
                  ? { kind: 'group', groupName: graphGroupName }
                  : compared.length > 0
                    ? { kind: 'friends', myName, friends: compared.map((f) => f.name) }
                    : { kind: 'personal', myName },
              )}
              subtitle={[periodText, kindText, !groupId ? sourceText : ''].filter(Boolean).join(' · ')}
            />
          ) : null}
        </>
      ) : null}

      {tab === 'rivals' ? <RivalsSection range={range} rangeKey={key} period={period} gameKind={gameKind} /> : null}
    </Screen>
  );
}

function AdvancedStats({ s, showCurrency }: { s: StatsSummary; showCurrency: boolean }) {
  const money = (c: number, sign = false) => formatMoney(c, s.currency, { sign });
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const items: { label: string; value: string; cents?: number | null; info: string }[] = [
    {
      label: 'Average buy-in',
      value: money(s.averageStakeCents),
      info: 'What you put in per session on average: all your buy-ins (and flip prices) added up, divided by the sessions you played.',
    },
    {
      label: 'Sessions played',
      value: String(s.sessions),
      info: 'How many finished sessions match the time frame and filters. A session with more than one game type counts once.',
    },
    {
      label: 'Hourly rate',
      value: s.hourlyCents === null ? '–' : `${money(s.hourlyCents, true)}/hr`,
      cents: s.hourlyCents,
      info: 'What you win or lose per hour: your net result divided by the hours you played. Only sessions with a real start and end time count, so logs without times are left out.',
    },
    {
      label: 'Win rate',
      value: `${Math.round(s.winRate * 100)}%`,
      info: 'The share of your sessions you finished up. Breaking even doesn’t count as a win.',
    },
    {
      label: 'Biggest win',
      value: s.biggestWinCents === null ? '–' : money(s.biggestWinCents, true),
      cents: s.biggestWinCents,
      info: 'Your best result in a single session.',
    },
    {
      label: 'Biggest loss',
      value: s.biggestLossCents === null ? '–' : money(s.biggestLossCents, true),
      cents: s.biggestLossCents,
      info: 'Your worst result in a single session.',
    },
    {
      label: 'Longest win streak',
      value: count(s.longestWinStreak, 'session', 'sessions'),
      info: 'The most sessions in a row you finished up, in the order they ended. A loss or breaking even ends the streak.',
    },
    {
      label: 'Longest loss streak',
      value: count(s.longestLossStreak, 'session', 'sessions'),
      info: 'The most sessions in a row you finished down, in the order they ended. A win or breaking even ends the streak.',
    },
    {
      label: 'Comeback rate',
      value: s.comebackRate === null ? '–' : `${Math.round(s.comebackRate * 100)}%`,
      info:
        'How often you rebuy and still finish up. Of the sessions where you rebought at least once, the share you ended up in. ' +
        (s.rebuySessions ? `You came back in ${s.comebacks} of ${s.rebuySessions}.` : 'It shows once you’ve rebought in a session.'),
    },
    {
      label: 'Most rebuys in a session',
      value: count(s.mostRebuys, 'rebuy', 'rebuys'),
      info: 'The most times you bought in again in one session. Your first buy-in isn’t a rebuy, so three buy-ins is two rebuys. Flips have no rebuys.',
    },
  ];
  return (
    <View style={styles.box}>
      {showCurrency ? <Text style={styles.currency}>{s.currency}</Text> : null}
      {items.map((i) => {
        const tone = i.cents === undefined || i.cents === null ? undefined : moneyTone(i.cents);
        return (
          <View key={i.label} style={styles.stat}>
            <View style={styles.statName}>
              <Text style={styles.statLabel}>{i.label}</Text>
              <IconButton symbol="info.circle" fallback="ⓘ" label={`About ${i.label}`} size={15} tint={colors.muted} onPress={() => Alert.alert(i.label, i.info)} />
            </View>
            <Text style={[styles.statValue, tone && { color: colors[tone] }]}>{i.value}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: space.sm },
  dates: { flexDirection: 'row', gap: space.md },
  date: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dateLabel: { color: colors.muted, fontSize: 15 },
  box: {
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hero: { gap: space.xs },
  heroLabel: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  heroContext: { color: colors.muted, fontSize: 13, marginBottom: space.xs },
  net: { color: colors.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  pill: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: radius.lg, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  pillText: { color: colors.text, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  currency: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  stat: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statName: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  statLabel: { color: colors.muted, fontSize: 16 },
  statValue: { color: colors.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  filters: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  filterLabel: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
