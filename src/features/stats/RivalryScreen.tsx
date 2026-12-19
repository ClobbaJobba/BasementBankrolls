import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getProfileView } from '../../api/people';
import { listMyGuests } from '../../api/guests';
import { ApiError, toApiError } from '../../api/rpc';
import { getGuestRivalrySessions, getRivalrySessions } from '../../api/stats';
import { useAuth } from '../../lib/auth';
import { formatMoney, moneyTone } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Card, SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { Dropdown } from '../../ui/Dropdown';
import { EmptyState } from '../../ui/EmptyState';
import { ScoreBoard } from '../../ui/ScoreBoard';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { gameTypeOptions } from '../filters/logFilters';
import { BankrollGraphCard } from './BankrollGraphCard';
import { buildLines, ME, shortDate } from './bankrollGraph';
import { bankrollRange, isBankrollPeriod, periodChip, periodLabel, type BankrollPeriod } from './bankrollRange';
import { recordHeadline, recordText, rivalPerson, rivalryCurrencies, rivalryDomain, rivalryGraphRows, summarizeRivalry } from './rivals';

/** The rivalry screen's time frames: the Stats ones (All time is the default from a profile).
 *  Custom only shows when Stats passed its days along. */
type RivalryPeriod = BankrollPeriod;
const BASE_PERIODS: RivalryPeriod[] = ['7d', '30d', '90d', 'ytd', 'all'];
const isPeriod = isBankrollPeriod;

/**
 * You vs one person or guest (route /rival/<id>, with ?guest=1 for a guest), counting only the
 * sessions you both played. The game type and time frame are pinned at the top like Stats; the
 * hero card has both faces (tap theirs for their profile or guest page), the record big, and a
 * scoreboard of both nets and your best and worst nights. Then a two-line graph of just those
 * sessions (shareable like any graph) and the sessions themselves. Opened from Stats > Rivals
 * (keeping its time frame and game type), a profile, or a guest's page.
 */
export function RivalryScreen() {
  const params = useLocalSearchParams<{ id: string; guest?: string; period?: string; from?: string; to?: string; kind?: string }>();
  const id = params.id;
  // A guest (no account) from Stats > Rivals or a guest's page: `id` is then the guest's id.
  const isGuest = params.guest === '1';
  const { profile } = useAuth();
  const hasCustom = params.period === 'custom' && !!params.from;
  const [period, setPeriod] = useState<RivalryPeriod>(isPeriod(params.period) && (params.period !== 'custom' || hasCustom) ? params.period : 'all');
  const [kind, setKind] = useState<string | null>(params.kind || null);
  const [currencyPick, setCurrencyPick] = useState<string | null>(null);

  const range: { from?: string; to?: string } =
    period === 'all'
      ? {}
      : period === 'custom'
        ? { ...(params.from ? { from: params.from } : {}), ...(params.to ? { to: params.to } : {}) }
        : bankrollRange(period, new Date());
  const key = period === 'custom' ? `${params.from}|${params.to}` : period;

  const person = useAsync(async (): Promise<RivalPerson> => {
    if (!isGuest) {
      const p = await getProfileView(id);
      return { id: p.id, displayName: p.displayName, avatarUrl: p.avatarUrl, guest: false };
    }
    const g = (await listMyGuests()).find((x) => x.id === id);
    if (!g) throw new ApiError('invalid_user');
    return { id: g.id, displayName: g.displayName, avatarUrl: null, guest: true };
  }, [id, isGuest]);
  const sessions = useAsync(
    () => (isGuest ? getGuestRivalrySessions(id, range, kind) : getRivalrySessions(id, range, kind)),
    [id, isGuest, key, kind],
  );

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
  const toneOf = (c: number) => (c > 0 ? ('win' as const) : c < 0 ? ('loss' as const) : undefined);

  // The graph runs over the time frame; for All time, from the first shared session.
  const { start, end } = rivalryDomain(range, inCurrency[0]?.ended_at);
  const rival = rivalPerson(them.id, them.displayName);
  const lines = currency ? buildLines(rivalryGraphRows(inCurrency, { id: them.id, name: them.displayName }), [ME, rival], currency, { start, end }) : [];

  const periods: RivalryPeriod[] = hasCustom ? [...BASE_PERIODS, 'custom'] : BASE_PERIODS;
  const customText = hasCustom && params.from ? `${shortDate(Date.parse(params.from), true)} – ${shortDate((params.to ? Date.parse(params.to) : end + 1) - 1, true)}` : '';
  const periodText = period === 'custom' ? customText : period === 'all' ? 'All time' : `${periodLabel[period]} (since ${shortDate(start, true)})`;
  const kindText = kind ? (gameTypeOptions().find((o) => o.key === kind)?.label ?? '') : 'All game types';

  const openThem = () => router.push(them.guest ? `/guest/${them.id}` : `/user/${them.id}`);
  const header = (
    <>
      <View style={styles.filters}>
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
      <Chips<RivalryPeriod>
        label="Time frame"
        hideLabel
        options={periods}
        value={period}
        onChange={setPeriod}
        format={(p) => periodChip[p]}
        describe={(p) => periodLabel[p]}
        fill
        byText
      />
      {currencies.length > 1 ? <Chips<string> label="Currency" hideLabel options={currencies} value={currency ?? ''} onChange={setCurrencyPick} /> : null}
    </>
  );
  const faces = (
    <View style={styles.faces}>
      <Avatar name={profile?.display_name ?? 'You'} path={profile?.avatar_url} size={52} />
      <Text style={styles.vs}>vs</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={them.guest ? `Open ${them.displayName}'s page` : `View ${them.displayName}'s profile`} onPress={openThem}>
        <Avatar name={them.displayName} path={them.avatarUrl} size={52} />
      </Pressable>
    </View>
  );

  return (
    <Screen scroll header={header}>
      <Stack.Screen options={{ title: 'Rivalry' }} />
      {!s ? (
        <>
          <Card>
            {faces}
            <Text style={styles.vsName}>{`You vs ${them.displayName}`}</Text>
          </Card>
          <EmptyState
            emoji="🃏"
            title="No sessions together"
            text={period === 'all' ? `Play a session with ${them.displayName} and it shows here.` : `Nothing in ${period === 'custom' ? 'these dates' : periodLabel[period].toLowerCase()}.`}
            action={period === 'all' ? undefined : { title: 'See all time', onPress: () => setPeriod('all') }}
          />
        </>
      ) : (
        <>
          <Card>
            {faces}
            <View style={styles.center}>
              <Text style={styles.record} accessibilityLabel={`Record ${s.wins} wins, ${s.losses} losses${s.ties ? `, ${s.ties} ties` : ''}`}>
                {recordText(s)}
              </Text>
              <Text style={styles.headline}>
                {`${recordHeadline(s, them.displayName)} · ${s.sessions} ${s.sessions === 1 ? 'session' : 'sessions'} together`}
              </Text>
            </View>
            <ScoreBoard
              rows={[
                { label: 'You', value: money(s.myNetCents), tone: toneOf(s.myNetCents) },
                { label: them.displayName, value: money(s.theirNetCents), tone: toneOf(s.theirNetCents) },
                {
                  label: 'Best night',
                  value: s.best ? `Ahead by ${formatMoney(s.best.marginCents, s.currency)} · ${shortDate(Date.parse(s.best.session.ended_at), true)}` : '–',
                },
                {
                  label: 'Worst night',
                  value: s.worst ? `Behind by ${formatMoney(-s.worst.marginCents, s.currency)} · ${shortDate(Date.parse(s.worst.session.ended_at), true)}` : '–',
                },
                { label: 'Last played', value: s.lastPlayedAt ? shortDate(Date.parse(s.lastPlayedAt), true) : '–' },
              ]}
            />
          </Card>

          <BankrollGraphCard
            lines={lines}
            currency={s.currency}
            start={start}
            end={end}
            title={`You vs ${them.displayName} · ${recordText(s)}`}
            subtitle={[periodText, kindText || 'All game types', 'Shared sessions only'].join(' · ')}
          />

          <View style={styles.sectionLine}>
            <SectionTitle>Sessions together</SectionTitle>
            <Text style={styles.count}>{String(inCurrency.length)}</Text>
          </View>
          <View style={styles.list}>
            {[...inCurrency].reverse().map((r, i) => (
              <Pressable
                key={r.session_id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${r.title}`}
                onPress={() => router.push(`/session/${r.session_id}`)}
                style={({ pressed }) => [styles.session, i > 0 && styles.divider, pressed && styles.pressed]}
              >
                <View style={styles.flex}>
                  <Text style={styles.sessionTitle}>{r.title}</Text>
                  <Text style={styles.sub}>{`${shortDate(Date.parse(r.ended_at), true)} · ${them.displayName} ${money(r.their_result_cents)}`}</Text>
                </View>
                <Text style={[styles.result, tone(r.my_result_cents)]}>{money(r.my_result_cents)}</Text>
                <Text style={styles.chev}>›</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

/** Who the rivalry is with: a person, or a guest without an account. */
interface RivalPerson {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  guest: boolean;
}

const styles = StyleSheet.create({
  faces: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.md },
  vs: { color: colors.muted, fontSize: 16, fontWeight: '800' },
  vsName: { color: colors.text, fontSize: 17, fontWeight: '700', textAlign: 'center', marginTop: space.sm },
  filters: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  center: { alignItems: 'center', gap: 2, marginVertical: space.sm },
  record: { color: colors.accent, fontSize: 44, fontWeight: '800', fontVariant: ['tabular-nums'] },
  headline: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  sectionLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { color: colors.muted, fontSize: 13 },
  list: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  session: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 4 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1, gap: 2 },
  sessionTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  sub: { color: colors.muted, fontSize: 13 },
  result: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  chev: { color: colors.muted, fontSize: 20 },
  pressed: { opacity: 0.6 },
});
