import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getProfileView } from '../../api/people';
import { toApiError } from '../../api/rpc';
import { getRivalrySessions } from '../../api/stats';
import { useAuth } from '../../lib/auth';
import { formatMoney, moneyTone } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { Dropdown } from '../../ui/Dropdown';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { Body, Title } from '../../ui/Title';
import { gameTypeOptions } from '../filters/logFilters';
import { BankrollGraphCard } from './BankrollGraphCard';
import { buildLines, ME, shortDate } from './bankrollGraph';
import { bankrollRange, periodLabel, type BankrollPeriod } from './bankrollRange';
import { recordHeadline, recordText, rivalPerson, rivalryCurrencies, rivalryDomain, rivalryGraphRows, summarizeRivalry } from './rivals';

/** The rivalry screen's time frames: the Stats ones plus All time (the default from a profile). */
type RivalryPeriod = Exclude<BankrollPeriod, 'custom'> | 'all' | 'custom';
const BASE_PERIODS: RivalryPeriod[] = ['week', 'month', 'year', 'all'];
const rivalryPeriodLabel: Record<RivalryPeriod, string> = { ...periodLabel, all: 'All time' };

function isPeriod(p: string | undefined): p is RivalryPeriod {
  return p === 'week' || p === 'month' || p === 'year' || p === 'all' || p === 'custom';
}

/**
 * You vs one person (route /rival/<id>), counting only the sessions you both played: your
 * head-to-head record big at the top, both nets, your best and worst nights against them,
 * a two-line graph of just those sessions (shareable like any graph), and the sessions themselves.
 * Opened from Stats > Rivals (keeping its time frame and game type), a profile, or a group's members.
 */
export function RivalryScreen() {
  const params = useLocalSearchParams<{ id: string; period?: string; from?: string; to?: string; kind?: string }>();
  const id = params.id;
  const { profile } = useAuth();
  const hasCustom = params.period === 'custom' && !!params.from;
  const [period, setPeriod] = useState<RivalryPeriod>(isPeriod(params.period) && (params.period !== 'custom' || hasCustom) ? params.period : 'all');
  const [kind, setKind] = useState<string | null>(params.kind || null);
  const [currencyPick, setCurrencyPick] = useState<string | null>(null);

  const range: { from?: string; to?: string } =
    period === 'all'
      ? {}
      : period === 'custom'
        ? { from: params.from, ...(params.to ? { to: params.to } : {}) }
        : bankrollRange(period, new Date());
  const key = period === 'custom' ? `${params.from}|${params.to}` : period;

  const person = useAsync(() => getProfileView(id), [id]);
  const sessions = useAsync(() => getRivalrySessions(id, range, kind), [id, key, kind]);

  if ((person.loading && !person.data) || (sessions.loading && !sessions.data && !sessions.error)) return <Loading />;
  if (!person.data || sessions.error) {
    const gone = toApiError(person.error ?? sessions.error).code === 'invalid_user';
    return (
      <ErrorView
        message={gone ? 'This rivalry isn’t available.' : undefined}
        onRetry={
          gone
            ? undefined
            : () => {
                void person.reload();
                void sessions.reload();
              }
        }
      />
    );
  }

  const them = person.data;
  const rows = sessions.data ?? [];
  const currencies = rivalryCurrencies(rows);
  const currency = currencyPick && currencies.includes(currencyPick) ? currencyPick : currencies[0];
  const inCurrency = currency ? rows.filter((r) => r.currency === currency) : [];
  const s = currency ? summarizeRivalry(rows, currency) : null;
  const money = (c: number) => formatMoney(c, currency ?? 'USD', { sign: true });
  const tone = (c: number) => {
    const t = moneyTone(c);
    return t ? { color: colors[t] } : undefined;
  };

  // The graph runs over the time frame; for All time, from the first shared session.
  const { start, end } = rivalryDomain(range, inCurrency[0]?.ended_at);
  const rival = rivalPerson(them.id, them.displayName);
  const lines = currency ? buildLines(rivalryGraphRows(inCurrency, { id: them.id, name: them.displayName }), [ME, rival], currency, { start, end }) : [];

  const periods: RivalryPeriod[] = hasCustom ? [...BASE_PERIODS, 'custom'] : BASE_PERIODS;
  const customText = hasCustom && params.from ? `${shortDate(Date.parse(params.from), true)} – ${shortDate((params.to ? Date.parse(params.to) : end + 1) - 1, true)}` : '';
  const periodText = period === 'custom' ? customText : period === 'all' ? 'All time' : `${periodLabel[period]} (since ${shortDate(start, true)})`;
  const kindText = kind ? (gameTypeOptions().find((o) => o.key === kind)?.label ?? '') : 'All game types';

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: 'Rivalry' }} />
      <View style={styles.faces}>
        <Avatar name={profile?.display_name ?? 'You'} path={profile?.avatar_url} size={56} />
        <Text style={styles.vs}>vs</Text>
        <Avatar name={them.displayName} path={them.avatarUrl} size={56} />
      </View>
      <Title>{`You vs ${them.displayName}`}</Title>

      <Chips<RivalryPeriod>
        label="Time frame"
        options={periods}
        value={period}
        onChange={setPeriod}
        format={(p) => (p === 'custom' ? 'Custom' : rivalryPeriodLabel[p])}
        fill
      />
      <View style={styles.filters}>
        <Text style={styles.filterLabel}>Game type:</Text>
        <Dropdown
          label="Game type"
          single
          allLabel="All game types"
          emptyText="All game types"
          options={gameTypeOptions()}
          selected={kind ? [kind] : []}
          onChange={(k) => setKind(k[0] ?? null)}
        />
      </View>
      {currencies.length > 1 ? <Chips<string> label="Currency" options={currencies} value={currency ?? ''} onChange={setCurrencyPick} /> : null}

      {!s ? (
        <Body muted>{`You and ${them.displayName} haven’t finished a session together in this time frame.`}</Body>
      ) : (
        <>
          <View style={styles.box}>
            <Text style={styles.record} accessibilityLabel={`Record ${s.wins} wins, ${s.losses} losses${s.ties ? `, ${s.ties} ties` : ''}`}>
              {recordText(s)}
            </Text>
            <Body muted>{recordHeadline(s, them.displayName)}</Body>
            <Body muted>
              {`${s.sessions} ${s.sessions === 1 ? 'session' : 'sessions'} together${s.ties ? ` · ${s.ties} ${s.ties === 1 ? 'tie' : 'ties'}` : ''}`}
            </Body>
          </View>

          <View style={styles.nets}>
            <View style={[styles.box, styles.netBox]}>
              <Text style={styles.netLabel}>You</Text>
              <Text style={[styles.net, tone(s.myNetCents)]}>{money(s.myNetCents)}</Text>
            </View>
            <View style={[styles.box, styles.netBox]}>
              <Text style={styles.netLabel} numberOfLines={1}>
                {them.displayName}
              </Text>
              <Text style={[styles.net, tone(s.theirNetCents)]}>{money(s.theirNetCents)}</Text>
            </View>
          </View>

          <View style={styles.box}>
            <Stat label="Best night" value={s.best ? `Ahead by ${formatMoney(s.best.marginCents, s.currency)}` : '–'} sub={s.best ? shortDate(Date.parse(s.best.session.ended_at), true) : undefined} />
            <Stat label="Worst night" value={s.worst ? `Behind by ${formatMoney(-s.worst.marginCents, s.currency)}` : '–'} sub={s.worst ? shortDate(Date.parse(s.worst.session.ended_at), true) : undefined} />
            <Stat label="Last played" value={s.lastPlayedAt ? shortDate(Date.parse(s.lastPlayedAt), true) : '–'} />
          </View>
          <Body muted>Poker money doesn’t go player to player, so this is who does better when you’re both at the table.</Body>

          <BankrollGraphCard
            lines={lines}
            currency={s.currency}
            start={start}
            end={end}
            title={`You vs ${them.displayName} · ${recordText(s)}`}
            subtitle={[periodText, kindText || 'All game types', 'Shared sessions only'].join(' · ')}
          />

          <SectionTitle>Sessions together</SectionTitle>
          {[...inCurrency].reverse().map((r) => (
            <Card key={r.session_id} onPress={() => router.push(`/session/${r.session_id}`)} label="Open session">
              <Row
                left={r.title}
                aside={shortDate(Date.parse(r.ended_at), true)}
                sub={`${r.group_name} · ${them.displayName} ${money(r.their_result_cents)}`}
                right={money(r.my_result_cents)}
                rightTone={moneyTone(r.my_result_cents)}
              />
            </Card>
          ))}
        </>
      )}
      <Button title={`View ${them.displayName}’s profile`} variant="secondary" onPress={() => router.push(`/user/${them.id}`)} />
    </Screen>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <View style={styles.statRight}>
        <Text style={styles.statValue}>{value}</Text>
        {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  faces: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  vs: { color: colors.muted, fontSize: 16, fontWeight: '700' },
  filters: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  filterLabel: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  box: {
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  record: { color: colors.accent, fontSize: 44, fontWeight: '800', fontVariant: ['tabular-nums'] },
  nets: { flexDirection: 'row', gap: space.sm },
  netBox: { flex: 1, gap: space.xs },
  netLabel: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  net: { color: colors.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  stat: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  statLabel: { color: colors.muted, fontSize: 16 },
  statRight: { alignItems: 'flex-end' },
  statValue: { color: colors.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statSub: { color: colors.muted, fontSize: 13 },
});
