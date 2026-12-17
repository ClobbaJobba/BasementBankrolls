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
import { Collapsible } from '../../ui/Collapsible';
import { Dropdown } from '../../ui/Dropdown';
import { IconButton } from '../../ui/IconButton';
import { Screen } from '../../ui/Screen';
import { colors, radius, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { gameTypeOptions, matchesFilters, sourceOptions } from '../filters/logFilters';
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
import { BANKROLL_PERIODS, bankrollRange, DEFAULT_PERIOD, periodLabel, startOfDay, type BankrollPeriod } from './bankrollRange';
import { PlayerPicker } from './PlayerPicker';
import { RivalsSection } from './RivalsSection';
import { summarize, type StatsSummary } from './statsSummary';

/** What the graph holds: just you, you and friends you pick, or everyone in one group (its id). */
const PERSONAL = 'personal';
const FRIENDS = 'friends';

/**
 * The Stats tab. The time frame and game type are pinned at the top and drive every section below:
 * - Win / Loss (open): your net for the time frame, filtered by which logs.
 * - Advanced stats (closed): average buy-in, sessions, hourly rate, win rate and more, with the same filters.
 * - Graphs (closed): Contents: Personal (just you), a group (everyone in it,
 *   with a Players menu to take people off) or Friends (you and up to 10 friends picked from a Friends menu).
 * - Rivals (closed): everyone you've played with, counting only shared sessions; tap one for the rivalry screen.
 */
export function StatsScreen() {
  const { profile } = useAuth();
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

  // The game type sits in the pinned header with the time frame and applies to every section.
  const [graphKind, setGraphKind] = useState<string | null>(null);
  const [sources, setSources] = useState<string[]>([]);
  const [contents, setContents] = useState<string>(PERSONAL);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [compared, setCompared] = useState<ComparedFriend[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [currencyPick, setCurrencyPick] = useState<string | null>(null);

  const results = useAsync(() => getMyResults(range), [key]);
  const friends = useAsync(listFriends, []);
  const groups = useAsync(listMyGroups, []);
  const groupId = contents !== PERSONAL && contents !== FRIENDS ? contents : null;
  const friendIds = contents === FRIENDS ? compared.map((f) => f.id) : [];
  // Pictures and usernames for the group's Players menu.
  const members = useAsync(() => (groupId ? listGroupMembers(groupId) : Promise.resolve([])), [groupId]);
  const series = useAsync(
    () => (groupId ? getGroupBankrollSeries(groupId, range, graphKind) : getBankrollSeries(friendIds, range, graphKind)),
    [key, groupId, friendIds.join(','), graphKind],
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
  const summaries = summarize((results.data ?? []).filter((r) => matchesFilters(r, { gameKinds: graphKind ? [graphKind] : [], sources })));

  const onContents = (next: string) => {
    if (next !== contents) setHidden(new Set());
    setContents(next);
    if (next === FRIENDS && compared.length === 0 && (friends.data?.length ?? 0) > 0) setPickerOpen(true);
  };
  const contentsOptions = [
    { key: PERSONAL, label: 'Personal', hint: 'Just you' },
    ...groupList.map((g) => ({ key: g.id, label: g.name, hint: 'Everyone in the group' })),
    { key: FRIENDS, label: 'Friends', hint: `You and up to ${MAX_FRIENDS} friends` },
  ];
  const contentsText = contentsOptions.find((o) => o.key === contents)?.label ?? 'Personal';

  // The graph: one currency at a time, from the start of the time frame to now.
  const rows = series.data ?? [];
  const currencies = currenciesIn(rows);
  const currency = currencyPick && currencies.includes(currencyPick) ? currencyPick : currencies[0];
  const { start, end } = graphDomain(range);
  const others = groupId ? groupPeople(rows) : contents === FRIENDS ? friendPeople(compared) : [];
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
  const kindText = graphKind ? (gameTypeOptions().find((o) => o.key === graphKind)?.label ?? '') : '';
  const periodText =
    period === 'custom' ? `${shortDate(start, true)} – ${shortDate(end - 1, true)}` : `${periodLabel[period]} (since ${shortDate(start, true)})`;

  const header = (
    <>
      <Chips<BankrollPeriod> label="Time frame" options={BANKROLL_PERIODS} value={period} onChange={setPeriod} format={(p) => periodLabel[p]} fill />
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
      <View style={styles.filters}>
        <Text style={styles.filterLabel}>Game type:</Text>
        <Dropdown
          label="Game type"
          single
          allLabel="All game types"
          emptyText="All game types"
          options={gameTypeOptions()}
          selected={graphKind ? [graphKind] : []}
          onChange={(k) => setGraphKind(k[0] ?? null)}
        />
      </View>
    </>
  );

  return (
    <Screen scroll header={header}>
      <Collapsible title="Win / Loss" initiallyOpen>
        <View style={styles.filters}>
          <Text style={styles.filterLabel}>View:</Text>
          <Dropdown
            label="Logs"
            emptyText="All logs"
            title="Which logs"
            allLabel="All logs"
            options={sourceOptions(groupList)}
            selected={sources}
            onChange={setSources}
          />
        </View>
        <View style={styles.box}>
          {results.error ? <Body muted>Couldn’t load your results. Switch tabs and come back to try again.</Body> : null}
          {results.data && summaries.length === 0 ? <Body muted>Nothing in this time frame.</Body> : null}
          {summaries.map((s) => {
            const tone = moneyTone(s.netCents);
            return (
              <Text key={s.currency} style={[styles.net, tone && { color: colors[tone] }]}>
                {formatMoney(s.netCents, s.currency, { sign: true })}
              </Text>
            );
          })}
        </View>
      </Collapsible>

      <Collapsible title="Advanced stats">
        {summaries.length === 0 ? <Body muted>Nothing in this time frame.</Body> : null}
        {summaries.map((s) => (
          <AdvancedStats key={s.currency} s={s} showCurrency={summaries.length > 1} />
        ))}
      </Collapsible>

      <Collapsible title="Graphs">
        <View style={styles.filters}>
          <Text style={styles.filterLabel}>View:</Text>
          <Dropdown label="Contents" title="Show on the graph" single options={contentsOptions} selected={[contents]} onChange={(k) => onContents(k[0] ?? PERSONAL)} />
        </View>
        {contents === FRIENDS ? (
          <View style={styles.filters}>
            <Text style={styles.filterLabel}>Compare:</Text>
            <PlayerPicker
              label="Friends"
              title="Compare with friends"
              players={friendPlayers}
              selected={compared.map((f) => f.id)}
              onToggle={(id) => {
                const f = friends.data?.find((x) => x.id === id);
                if (f) setCompared((current) => toggleFriend(current, { id: f.id, name: f.displayName }));
              }}
              max={MAX_FRIENDS}
              emptyText="Add friends on the Account tab to compare bankrolls."
              open={pickerOpen}
              onOpenChange={setPickerOpen}
            />
          </View>
        ) : null}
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
              open={pickerOpen}
              onOpenChange={setPickerOpen}
            />
          </View>
        ) : null}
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
                ? { kind: 'group', groupName: contentsText }
                : contents === FRIENDS
                  ? { kind: 'friends', myName: profile?.display_name ?? 'You', friends: compared.map((f) => f.name) }
                  : { kind: 'personal', myName: profile?.display_name ?? 'You' },
            )}
            subtitle={[periodText, kindText || 'All game types'].join(' · ')}
          />
        ) : null}
      </Collapsible>

      <Collapsible title="Rivals">
        <RivalsSection range={range} rangeKey={key} period={period} gameKind={graphKind} />
      </Collapsible>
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
  net: { color: colors.text, fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  currency: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  stat: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statName: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  statLabel: { color: colors.muted, fontSize: 16 },
  statValue: { color: colors.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  filters: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  filterLabel: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
