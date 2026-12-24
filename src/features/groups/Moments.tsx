import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import type { ComebackMoment, GroupMoment, HotMoment, MomentPlayer, RivalryMoment } from '../../api/groupPage';
import { formatMoney } from '../../lib/money';
import { Avatar, initials } from '../../ui/Avatar';
import { ProfileLink } from '../../ui/ProfileLink';
import { colors, radius, space } from '../../ui/theme';
import { comebackText, hotText, rivalryText } from './momentText';
import { nightsText } from './seasons';

/** How much of the next card shows at the edge, so it's clear you can swipe. */
const PEEK = 36;
const GAP = space.sm + 2;
/** The most nights a card draws one by one: the latest ones. */
const LAST = 8;

const titles: Record<GroupMoment['kind'], string> = { rivalry: 'Recent rivalry', comeback: 'Comeback season', hot: 'Running hot' };

/**
 * The moments on a group's Highlights, one card each: swipe sideways for the next, with a dot
 * for each. One card fills the width and has no dots, and with none there's nothing here.
 * To add a kind: a card in the database's `group_moments`, its type in groupPage.ts, a title
 * above and what it draws in `MomentBody`.
 */
export function Moments({ moments, currency }: { moments: GroupMoment[]; currency: string }) {
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  // A kind this version of the app doesn't know yet is left out.
  const known = moments.filter((m) => titles[m.kind]);
  if (known.length === 0) return null;
  const single = known.length === 1;
  const card = single ? width : width - PEEK;
  const step = card + GAP;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.wrap}>
      <ScrollView
        horizontal
        scrollEnabled={!single}
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={step}
        accessibilityLabel="Moments"
        // Out to the edges of the screen, so cards slide off it and not off the page's margin.
        style={styles.strip}
        contentContainerStyle={styles.cards}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          // The last card can't scroll as far as the others, so the end counts as it.
          const atEnd = contentOffset.x + layoutMeasurement.width >= contentSize.width - 2;
          if (step > GAP) setPage(atEnd ? known.length - 1 : Math.max(0, Math.min(known.length - 1, Math.round(contentOffset.x / step))));
        }}
      >
        {known.map((m) => (
          <View key={m.kind} style={[styles.card, { width: card > 0 ? card : undefined }]}>
            <View style={styles.head}>
              <Text style={styles.heading} accessibilityRole="header">
                {titles[m.kind]}
              </Text>
              <Text style={styles.when}>{whenText(m)}</Text>
            </View>
            <MomentBody moment={m} currency={currency} />
          </View>
        ))}
      </ScrollView>
      {single ? null : (
        <View style={styles.dots} accessible accessibilityLabel={`Moment ${page + 1} of ${known.length}`}>
          {known.map((m, i) => (
            <View key={m.kind} style={[styles.dot, i === page && styles.dotOn]} />
          ))}
        </View>
      )}
    </View>
  );
}

function whenText(m: GroupMoment): string {
  if (m.kind === 'rivalry') return m.inSpan ? 'This season' : 'All time';
  const n = m.kind === 'comeback' ? m.nightsSince : Math.min(m.nights.length, LAST);
  return n === 1 ? 'Last night' : `Last ${nightsText(n)}`;
}

function MomentBody({ moment, currency }: { moment: GroupMoment; currency: string }) {
  const now = new Date();
  switch (moment.kind) {
    case 'rivalry':
      return <Rivalry moment={moment} now={now} />;
    case 'comeback':
      return (
        <>
          <Player player={moment.player} value={formatMoney(moment.nowCents - moment.lowCents, currency, { sign: true })} label="from the low point" />
          <ComebackLine moment={moment} />
          <Text style={styles.text}>{comebackText(moment, currency, now)}</Text>
        </>
      );
    case 'hot':
      return (
        <>
          <Player player={moment.player} value={`${moment.wins} in a row`} label={`up ${formatMoney(moment.wonCents, currency)}`} />
          <NightBars nights={moment.nights.slice(-LAST)} />
          <Text style={styles.text}>{hotText(moment, currency, now)}</Text>
        </>
      );
  }
}

function Rivalry({ moment: r, now }: { moment: RivalryMoment; now: Date }) {
  const results = r.results.slice(-LAST);
  return (
    <>
      <View style={styles.rivals}>
        <Side side={r.a} />
        <Text style={styles.score}>{`${r.a.wins} – ${r.b.wins}`}</Text>
        <Side side={r.b} />
      </View>
      {/* Who finished ahead each night, oldest first. The text below says it in words. */}
      <View style={styles.wins} accessible={false} importantForAccessibility="no-hide-descendants">
        {results.map((n, i) => {
          const winner = n.winner === r.a.userId ? r.a : n.winner === r.b.userId ? r.b : null;
          const tone = winner === r.a ? styles.winA : winner === r.b ? styles.winB : null;
          return (
            <View key={i} style={[styles.win, tone]}>
              <Text style={[styles.winText, winner && { color: winner === r.a ? colors.win : colors.loss }]} numberOfLines={1}>
                {winner ? initials(winner.name) : '–'}
              </Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.text}>{rivalryText(r, now)}</Text>
    </>
  );
}

function Side({ side }: { side: MomentPlayer }) {
  return (
    <View style={styles.side}>
      <Avatar name={side.name} path={side.avatar} size={50} />
      <ProfileLink userId={side.userId} name={side.name} style={styles.name} />
    </View>
  );
}

/** Who a card is about, with its big number on the right. */
function Player({ player, value, label }: { player: MomentPlayer; value: string; label: string }) {
  return (
    <View style={styles.player}>
      <Avatar name={player.name} path={player.avatar} size={50} />
      <View style={styles.who}>
        <ProfileLink userId={player.userId} name={player.name} style={styles.name} />
        <Text style={styles.sub} numberOfLines={1}>{`@${player.username}`}</Text>
      </View>
      <View style={styles.figure}>
        <Text style={styles.value}>{value}</Text>
        <Text style={styles.sub}>{label}</Text>
      </View>
    </View>
  );
}

const CHART = 72;

/** Drawn at the width it's given, once that's known. */
function Chart({ children }: { children(width: number): ReactNode }) {
  const [width, setWidth] = useState(0);
  return (
    <View style={styles.chart} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessible={false} importantForAccessibility="no-hide-descendants">
      {width > 0 ? (
        <Svg width={width} height={CHART}>
          {children(width)}
        </Svg>
      ) : null}
    </View>
  );
}

/** Their running total: red down to the low point, green from there. */
function ComebackLine({ moment }: { moment: ComebackMoment }) {
  const all = [0, ...moment.line];
  const low = all.length - 1 - moment.nightsSince;
  const lo = Math.min(...all);
  const spread = Math.max(...all) - lo || 1;
  const pad = 6;
  return (
    <Chart>
      {(width) => {
        const x = (i: number) => pad + (i / (all.length - 1)) * (width - pad * 2);
        const y = (c: number) => pad + (1 - (c - lo) / spread) * (CHART - pad * 2);
        const points = (from: number, to: number) => all.slice(from, to + 1).map((c, i) => `${x(from + i)},${y(c)}`).join(' ');
        const line = { fill: 'none', strokeWidth: 2.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
        const end = all.length - 1;
        return (
          <>
            <Line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke={colors.border} strokeWidth={1} strokeDasharray="4 4" />
            <Polyline points={points(0, low)} stroke={colors.loss} {...line} />
            <Polyline points={points(low, end)} stroke={colors.win} {...line} />
            <Circle cx={x(low)} cy={y(all[low])} r={4.5} fill={colors.loss} />
            <Circle cx={x(end)} cy={y(all[end])} r={4.5} fill={colors.win} />
          </>
        );
      }}
    </Chart>
  );
}

/** One bar a night: up for a win, down for the loss before the run. */
function NightBars({ nights }: { nights: HotMoment['nights'] }) {
  const up = Math.max(...nights.map((n) => n.cents), 1);
  const down = Math.max(...nights.map((n) => -n.cents), 0);
  // A big loss before a run of small wins mustn't squash the wins, so it gets at most a third.
  const below = down === 0 ? 0 : Math.min(CHART / 3, Math.max(6, (down / (up + down)) * CHART));
  const above = CHART - below;
  return (
    <View style={styles.chart} accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={styles.bars}>
        {nights.map((n, i) => (
          <View key={i} style={styles.barSlot}>
            <View style={[styles.barUp, { height: above }]}>
              {n.cents > 0 ? <View style={[styles.bar, { height: Math.max(4, (n.cents / up) * above), backgroundColor: colors.win }]} /> : null}
            </View>
            <View style={{ height: below }}>{n.cents < 0 ? <View style={[styles.bar, { height: below, backgroundColor: colors.loss }]} /> : null}</View>
          </View>
        ))}
      </View>
      <View style={[styles.base, { top: above }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm + 2 },
  strip: { marginHorizontal: -space.md, flexGrow: 0 },
  cards: { paddingHorizontal: space.md, gap: GAP },
  // The tallest card sets the height, and the others' text sits at the bottom.
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm + 4, justifyContent: 'space-between' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm },
  heading: { color: colors.accent, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  when: { color: colors.muted, fontSize: 14, flexShrink: 1 },
  rivals: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  side: { flex: 1, alignItems: 'center', gap: 6 },
  score: { color: colors.text, fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  wins: { flexDirection: 'row', gap: 6 },
  win: { flex: 1, alignItems: 'center', paddingVertical: 5, borderRadius: radius.sm, backgroundColor: colors.background },
  winA: { backgroundColor: 'rgba(76,194,122,0.18)' },
  winB: { backgroundColor: 'rgba(240,122,106,0.18)' },
  winText: { color: colors.muted, fontSize: 12.5, fontWeight: '800' },
  player: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2 },
  who: { flex: 1, minWidth: 0, gap: 2 },
  sub: { color: colors.muted, fontSize: 13.5 },
  figure: { alignItems: 'flex-end', gap: 2 },
  value: { color: colors.win, fontSize: 21, fontWeight: '800', fontVariant: ['tabular-nums'] },
  chart: { height: CHART },
  bars: { flexDirection: 'row', gap: space.sm + 4, paddingHorizontal: space.sm },
  barSlot: { flex: 1 },
  barUp: { justifyContent: 'flex-end' },
  bar: { borderRadius: 4 },
  base: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.border },
  text: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 7 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotOn: { backgroundColor: colors.accent },
});
