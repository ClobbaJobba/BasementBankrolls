import { useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Polyline, Text as SvgText } from 'react-native-svg';

import { formatMoney, moneyTone } from '../../lib/money';
import { colors, space } from '../../ui/theme';
import { axisMoney, nearestSession, niceTicks, sessionResultsAt, sessionTimes, shortDate, valuesAt, type GraphLine } from './bankrollGraph';

const DEFAULT_HEIGHT = 220;
const PAD = { left: 52, right: 12, top: 10, bottom: 24 };

interface Props {
  lines: GraphLine[];
  currency: string;
  start: number;
  end: number;
  /** A fixed width (the shared picture); otherwise it fills the space it's given. */
  width?: number;
  height?: number;
}

/**
 * Running-bankroll lines on one money axis, with the $0 line marked. Touch and drag across
 * the chart and it locks onto the nearest logged session: its date, each person's total
 * then, and what that session won or lost for whoever played it.
 */
export function BankrollChart({ lines, currency, start, end, width: fixedWidth, height = DEFAULT_HEIGHT }: Props) {
  const [measured, setWidth] = useState(0);
  const width = fixedWidth ?? measured;
  const [touchT, setTouchT] = useState<number | null>(null);

  const all = lines.flatMap((l) => l.points.map((p) => p.cents));
  const ticks = niceTicks(Math.min(...all), Math.max(...all));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const plotW = Math.max(1, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const span = Math.max(1, end - start);
  const x = (t: number) => PAD.left + ((t - start) / span) * plotW;
  const y = (c: number) => PAD.top + (1 - (c - yMin) / (yMax - yMin)) * plotH;
  const withYear = new Date(start).getFullYear() !== new Date(end).getFullYear();

  const times = sessionTimes(lines);
  const onTouch = (e: GestureResponderEvent) => {
    const px = Math.min(Math.max(e.nativeEvent.locationX, PAD.left), PAD.left + plotW);
    const snapped = nearestSession(times, start + ((px - PAD.left) / plotW) * span);
    if (snapped !== touchT) setTouchT(snapped);
  };

  // Each line steps at a session: flat until the session, then up or down to the new total.
  const pointsAttr = (l: GraphLine) => {
    const out: string[] = [];
    l.points.forEach((p, i) => {
      if (i > 0) out.push(`${x(p.t)},${y(l.points[i - 1].cents)}`);
      out.push(`${x(p.t)},${y(p.cents)}`);
    });
    return out.join(' ');
  };
  const showDots = lines.reduce((n, l) => n + l.sessions, 0) <= 80;
  const readout = touchT === null ? null : valuesAt(lines, touchT);
  const played = touchT === null ? new Map<string, number>() : sessionResultsAt(lines, touchT);

  return (
    <View style={{ height: height }}>
      <View
        style={StyleSheet.absoluteFill}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={onTouch}
        onResponderMove={onTouch}
        onResponderRelease={() => setTouchT(null)}
        onResponderTerminate={() => setTouchT(null)}
        accessible
        accessibilityLabel={`Bankroll graph. ${lines
          .map((l) => `${l.isMe ? 'You' : l.name}: ${formatMoney(l.totalCents, currency, { sign: true })}`)
          .join('. ')}`}
      >
        {width > 0 ? (
          <Svg width={width} height={height}>
            {ticks.map((t) => (
              <G key={t}>
                <Line
                  x1={PAD.left}
                  x2={PAD.left + plotW}
                  y1={y(t)}
                  y2={y(t)}
                  stroke={t === 0 ? colors.muted : colors.border}
                  strokeWidth={t === 0 ? 1 : 0.5}
                />
                <SvgText x={PAD.left - 6} y={y(t) + 4} fontSize={11} fill={colors.muted} textAnchor="end">
                  {axisMoney(t, currency)}
                </SvgText>
              </G>
            ))}
            <SvgText x={PAD.left} y={height - 6} fontSize={11} fill={colors.muted} textAnchor="start">
              {shortDate(start, withYear)}
            </SvgText>
            <SvgText x={PAD.left + plotW} y={height - 6} fontSize={11} fill={colors.muted} textAnchor="end">
              {shortDate(end, withYear)}
            </SvgText>
            {/* Friends underneath, you on top. */}
            {[...lines].reverse().map((l) => (
              <G key={l.id}>
                <Polyline
                  points={pointsAttr(l)}
                  fill="none"
                  stroke={l.color}
                  strokeWidth={l.isMe ? 2.5 : 2}
                  strokeDasharray={l.dash}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {showDots
                  ? l.points
                      .filter((p) => p.session)
                      .map((p, i) => (
                        <Circle key={i} cx={x(p.t)} cy={y(p.cents)} r={3} fill={l.color} stroke={colors.surface} strokeWidth={1.5} />
                      ))
                  : null}
              </G>
            ))}
            {touchT !== null ? (
              <G>
                <Line x1={x(touchT)} x2={x(touchT)} y1={PAD.top} y2={PAD.top + plotH} stroke={colors.text} strokeWidth={1} opacity={0.6} />
                {/* A bigger ring on each session the line locked onto. */}
                {(readout ?? [])
                  .filter(({ line }) => played.has(line.id))
                  .map(({ line, cents }) => (
                    <Circle key={line.id} cx={x(touchT)} cy={y(cents)} r={6} fill={line.color} stroke={colors.surface} strokeWidth={2} />
                  ))}
              </G>
            ) : null}
          </Svg>
        ) : null}
      </View>
      {readout ? (
        <View style={styles.readout} pointerEvents="none">
          <Text style={styles.readoutDate}>{shortDate(touchT ?? start, true)}</Text>
          {readout.map(({ line, cents }) => {
            const session = played.get(line.id);
            return (
              <Text key={line.id} style={styles.readoutRow}>
                <Text style={{ color: line.color }}>● </Text>
                {line.isMe ? 'You' : line.name}{' '}
                <Text style={toneStyle(cents)}>{formatMoney(cents, currency, { sign: true })}</Text>
                {session !== undefined ? (
                  <Text style={styles.readoutSession}>
                    {'  this session '}
                    <Text style={toneStyle(session)}>{formatMoney(session, currency, { sign: true })}</Text>
                  </Text>
                ) : null}
              </Text>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

function toneStyle(cents: number) {
  const t = moneyTone(cents);
  return t === 'win' ? styles.win : t === 'loss' ? styles.loss : undefined;
}

const styles = StyleSheet.create({
  // Floats over the top of the chart while you touch it, so nothing below moves.
  readout: {
    position: 'absolute',
    top: 0,
    left: PAD.left,
    right: PAD.right,
    padding: space.sm,
    gap: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(15, 26, 20, 0.92)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  readoutDate: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  readoutRow: { color: colors.text, fontSize: 13 },
  readoutSession: { color: colors.muted, fontSize: 12 },
  win: { color: colors.win },
  loss: { color: colors.loss },
});
