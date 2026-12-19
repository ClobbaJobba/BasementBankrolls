import Svg, { Circle, Defs, Line, LinearGradient, Polygon, Polyline, Stop, Text as SvgText } from 'react-native-svg';

import { colors } from '../../ui/theme';
import { axisMoney, sparkRange, valuesAt, type GraphLine } from './bankrollGraph';

interface Props {
  line: GraphLine;
  start: number;
  end: number;
  width: number;
  height: number;
  currency: string;
  /** The big one (just you): thicker line, stronger fade, and the high and low marked. */
  big?: boolean;
  /** While touching: the session time the hairline is on. */
  cursor?: number | null;
  /** True when this person played the session the hairline is on. */
  playedAtCursor?: boolean;
}

/** Room above and below the line in the big one, for the High and Low labels. */
const LABEL_ROOM = 22;

/**
 * One person’s running bankroll as a sparkline on the Graphs tab: no axis or grid, straight lines from session
 * to session, a soft fade down to a faint dotted $0 line, and a glowing dot where they are now.
 * The line fills its own height, so the shape shows whatever the size; the total says the size.
 */
export function BankrollSparkline({ line, start, end, width, height, currency, big, cursor = null, playedAtCursor }: Props) {
  const { lo, hi } = sparkRange(line);
  const padTop = big ? LABEL_ROOM : 4;
  const padBottom = big ? LABEL_ROOM : 4;
  const edge = big ? 8 : 5; // so the end dots aren't cut off
  const span = Math.max(1, end - start);
  const x = (t: number) => edge + ((t - start) / span) * (width - edge * 2);
  const y = (c: number) => padTop + (1 - (c - lo) / (hi - lo)) * (height - padTop - padBottom);
  const pts = line.points.map((p) => `${x(p.t).toFixed(1)},${y(p.cents).toFixed(1)}`).join(' ');
  const zero = y(0);
  const last = line.points[line.points.length - 1];
  const fadeId = `fade${line.id.replace(/[^a-zA-Z0-9]/g, '')}${big ? 'b' : ''}`;

  const sessions = line.points.filter((p) => p.session);
  const high = sessions.reduce<(typeof sessions)[number] | null>((m, p) => (p.cents > 0 && (!m || p.cents > m.cents) ? p : m), null);
  const low = sessions.reduce<(typeof sessions)[number] | null>((m, p) => (p.cents < 0 && (!m || p.cents < m.cents) ? p : m), null);
  // Labels near an edge line up with it instead of hanging off the side.
  const anchor = (px: number) => (px < 40 ? 'start' : px > width - 40 ? 'end' : 'middle');
  const atCursor = cursor === null ? null : valuesAt([line], cursor)[0].cents;

  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={line.color} stopOpacity={big ? 0.32 : 0.22} />
          <Stop offset="1" stopColor={line.color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Line x1={0} x2={width} y1={zero} y2={zero} stroke="#3A5143" strokeWidth={1} strokeDasharray="2 4" />
      <Polygon points={`${x(start)},${zero} ${pts} ${x(last.t)},${zero}`} fill={`url(#${fadeId})`} />
      <Polyline points={pts} fill="none" stroke={line.color} strokeWidth={big ? 2.6 : 2} strokeLinejoin="round" strokeLinecap="round" />
      {big ? (
        <>
          <SvgText x={width} y={zero - 5} fontSize={10.5} fill="#5F7568" textAnchor="end">
            {axisMoney(0, currency)}
          </SvgText>
          {high ? (
            <>
              <Circle cx={x(high.t)} cy={y(high.cents)} r={3.5} fill={colors.win} stroke={colors.surface} strokeWidth={1.5} />
              <SvgText x={x(high.t)} y={y(high.cents) - 9} fontSize={11} fontWeight="700" fill={colors.win} textAnchor={anchor(x(high.t))}>
                {`High ${axisMoney(high.cents, currency)}`}
              </SvgText>
            </>
          ) : null}
          {low ? (
            <>
              <Circle cx={x(low.t)} cy={y(low.cents)} r={3.5} fill={colors.loss} stroke={colors.surface} strokeWidth={1.5} />
              <SvgText x={x(low.t)} y={y(low.cents) + 18} fontSize={11} fontWeight="700" fill={colors.loss} textAnchor={anchor(x(low.t))}>
                {`Low ${axisMoney(low.cents, currency)}`}
              </SvgText>
            </>
          ) : null}
        </>
      ) : null}
      {cursor !== null && atCursor !== null ? (
        <>
          <Line x1={x(cursor)} x2={x(cursor)} y1={0} y2={height} stroke={colors.text} strokeOpacity={0.55} strokeWidth={1} />
          {playedAtCursor ? (
            <Circle cx={x(cursor)} cy={y(atCursor)} r={big ? 6 : 4.5} fill={line.color} stroke={colors.surface} strokeWidth={2} />
          ) : (
            <Circle cx={x(cursor)} cy={y(atCursor)} r={3} fill={colors.surface} stroke={line.color} strokeWidth={1.5} />
          )}
        </>
      ) : (
        <>
          <Circle cx={x(last.t)} cy={y(last.cents)} r={big ? 7 : 5} fill={line.color} opacity={0.25} />
          <Circle cx={x(last.t)} cy={y(last.cents)} r={big ? 3.6 : 2.8} fill={line.color} />
        </>
      )}
    </Svg>
  );
}
