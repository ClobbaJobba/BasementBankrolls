import { useState, type ReactNode } from "react";
import {
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";

import { formatMoney, moneyTone } from "../../lib/money";
import { colors, radius, space } from "../../ui/theme";
import {
  bestAndWorst,
  changeSince,
  nearestSession,
  ordinal,
  rankLines,
  sessionResultsAt,
  sessionTimes,
  shortDate,
  valuesAt,
  type GraphLine,
} from "./bankrollGraph";
import { BankrollSparkline } from "./BankrollSparkline";

/** Where the graph is drawn: in the app, or on a shared tall (9:16) or square picture. */
export type ChartSize = "app" | "tall" | "square";

interface Props {
  lines: GraphLine[];
  currency: string;
  start: number;
  end: number;
  /** A fixed width (the shared picture); otherwise it fills the space it's given. */
  width?: number;
  size?: ChartSize;
}

const DAY = 24 * 3600 * 1000;
/** Columns either side of each comparison sparkline. */
const NAME_W = 84;
const TOTAL_W = 104;

/**
 * Running bankrolls as sparklines. Just you: one big sparkline under your net, with your high
 * and low, and your best and worst nights. With friends or a group: one row each, ranked by
 * total. Touch and drag and a hairline locks onto the nearest logged session (in every row at
 * once), and the totals turn into each person's bankroll then plus what that night won or lost.
 */
export function BankrollChart({
  lines,
  currency,
  start,
  end,
  width: fixedWidth,
  size = "app",
}: Props) {
  const [measured, setWidth] = useState(0);
  const width = fixedWidth ?? measured;
  const [touchT, setTouchT] = useState<number | null>(null);
  const times = sessionTimes(lines);
  const withYear =
    new Date(start).getFullYear() !== new Date(end).getFullYear();

  // The touch strip lies exactly over the sparkline, so its x is the graph's x.
  const touchProps = (sparkW: number, edge: number) => {
    const onTouch = (e: GestureResponderEvent) => {
      const px = Math.min(
        Math.max(e.nativeEvent.locationX - edge, 0),
        sparkW - edge * 2,
      );
      const snapped = nearestSession(
        times,
        start + (px / Math.max(1, sparkW - edge * 2)) * (end - start),
      );
      if (snapped !== touchT) setTouchT(snapped);
    };
    return {
      onStartShouldSetResponder: () => true,
      onResponderGrant: onTouch,
      onResponderMove: onTouch,
      onResponderRelease: () => setTouchT(null),
      onResponderTerminate: () => setTouchT(null),
    };
  };

  const label = `Bankroll graph. ${lines.map((l) => `${l.isMe ? "You" : l.name}: ${formatMoney(l.totalCents, currency, { sign: true })}`).join(". ")}`;
  const readout = touchT === null ? null : valuesAt(lines, touchT);
  const played =
    touchT === null
      ? new Map<string, number>()
      : sessionResultsAt(lines, touchT);
  const valueOf = (l: GraphLine) =>
    readout?.find((r) => r.line.id === l.id)?.cents ?? l.totalCents;

  // Under the graph: the first and last day, or while touching, the day the hairline is on.
  const footer = (inset: { left: number; right: number }) => (
    <View
      style={[
        styles.dates,
        touchT !== null && styles.datesTouching,
        { paddingLeft: inset.left, paddingRight: inset.right },
      ]}
    >
      {touchT !== null ? (
        <View style={styles.pill}>
          <Text style={styles.pillText}>{shortDate(touchT, true)}</Text>
        </View>
      ) : (
        <>
          <Text style={styles.date}>{shortDate(start, withYear)}</Text>
          <Text style={styles.date}>{shortDate(end, withYear)}</Text>
        </>
      )}
    </View>
  );

  const measure = fixedWidth
    ? undefined
    : (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  if (lines.length === 1) {
    const me = lines[0];
    const sparkH = size === "tall" ? 260 : size === "square" ? 120 : 150;
    const night = played.get(me.id);
    const { best, worst } = bestAndWorst(me);
    // Only worth saying when the time frame is longer than the 30 days it covers.
    const recent =
      end - start > 31 * DAY ? changeSince(me, end - 30 * DAY) : null;
    let aside: ReactNode = null;
    if (touchT !== null) {
      aside =
        night !== undefined ? (
          <Text style={styles.aside}>
            <Text style={tone(night)}>
              {formatMoney(night, currency, { sign: true })}
            </Text>
            <Text style={styles.muted}> that night</Text>
          </Text>
        ) : null;
    } else if (recent !== null) {
      aside = (
        <Text
          style={[styles.aside, tone(recent) ?? styles.muted]}
        >{`${formatMoney(recent, currency, { sign: true })} past 30 days`}</Text>
      );
    }
    return (
      <View
        onLayout={measure}
        style={styles.solo}
        accessible
        accessibilityLabel={label}
      >
        <View style={styles.bigRow}>
          <Text
            style={[
              styles.big,
              size === "square" && styles.bigSquare,
              tone(valueOf(me)),
            ]}
          >
            {formatMoney(valueOf(me), currency, { sign: true })}
          </Text>
          {aside}
        </View>
        <View style={{ height: sparkH }}>
          {width > 0 ? (
            <>
              <BankrollSparkline
                line={me}
                start={start}
                end={end}
                width={width}
                height={sparkH}
                currency={currency}
                big
                cursor={touchT}
                playedAtCursor={night !== undefined}
              />
              <View
                style={StyleSheet.absoluteFill}
                {...touchProps(width, 8)}
                testID="spark-touch-me"
              />
            </>
          ) : null}
        </View>
        {footer({ left: 0, right: 0 })}
        {size !== "square" && me.sessions > 0 ? (
          <View style={styles.tiles}>
            <Tile label="Sessions" value={String(me.sessions)} />
            <Tile
              label="Best"
              value={
                best === null
                  ? "–"
                  : formatMoney(best, currency, { sign: true })
              }
              cents={best}
            />
            <Tile
              label="Worst"
              value={
                worst === null
                  ? "–"
                  : formatMoney(worst, currency, { sign: true })
              }
              cents={worst}
            />
          </View>
        ) : null}
      </View>
    );
  }

  const ranked = rankLines(lines);
  const sparkW = Math.max(1, width - NAME_W - TOTAL_W - space.sm * 2);
  // On a shared picture the rows shrink so up to 11 people fit.
  const rowH =
    size === "tall"
      ? Math.min(56, Math.floor(440 / lines.length))
      : size === "square"
        ? Math.min(52, Math.floor(220 / lines.length))
        : 60;
  const sparkH = Math.max(22, rowH - 16);

  return (
    <View onLayout={measure} accessible accessibilityLabel={label}>
      {ranked.map(({ line, place }, i) => {
        const night = played.get(line.id);
        return (
          <View
            key={line.id}
            style={[styles.row, { height: rowH }, i > 0 && styles.rowLine]}
          >
            <View style={{ width: NAME_W }}>
              <View style={styles.who}>
                <View style={[styles.dot, { backgroundColor: line.color }]} />
                <Text style={styles.name} numberOfLines={1}>
                  {line.isMe ? "You" : line.name}
                </Text>
              </View>
              <Text style={[styles.place, place === 1 && styles.first]}>
                {ordinal(place)}
              </Text>
            </View>
            <View style={{ width: sparkW, height: sparkH }}>
              {width > 0 ? (
                <BankrollSparkline
                  line={line}
                  start={start}
                  end={end}
                  width={sparkW}
                  height={sparkH}
                  currency={currency}
                  cursor={touchT}
                  playedAtCursor={night !== undefined}
                />
              ) : null}
              <View
                style={StyleSheet.absoluteFill}
                {...touchProps(sparkW, 5)}
                testID={`spark-touch-${line.id}`}
              />
            </View>
            <View style={styles.total}>
              <Text
                style={[styles.totalText, tone(valueOf(line))]}
                numberOfLines={1}
              >
                {formatMoney(valueOf(line), currency, { sign: true })}
              </Text>
              {touchT === null ? (
                <Text style={styles.sub} numberOfLines={1}>
                  {line.sessions} {line.sessions === 1 ? "session" : "sessions"}
                </Text>
              ) : night !== undefined ? (
                <Text style={styles.sub} numberOfLines={1}>
                  <Text style={tone(night)}>
                    {formatMoney(night, currency, { sign: true })}
                  </Text>{" "}
                  that night
                </Text>
              ) : (
                <Text style={styles.sub} numberOfLines={1}>
                  didn’t play
                </Text>
              )}
            </View>
          </View>
        );
      })}
      {footer({ left: NAME_W + space.sm, right: TOTAL_W + space.sm })}
    </View>
  );
}

function Tile({
  label,
  value,
  cents,
}: {
  label: string;
  value: string;
  cents?: number | null;
}) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={[styles.tileValue, cents != null && tone(cents)]}>
        {value}
      </Text>
    </View>
  );
}

function tone(cents: number) {
  const t = moneyTone(cents);
  return t === "win" ? styles.win : t === "loss" ? styles.loss : undefined;
}

const styles = StyleSheet.create({
  solo: { gap: space.xs },
  bigRow: {
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
    columnGap: space.sm,
    marginBottom: space.xs,
  },
  big: {
    color: colors.text,
    fontSize: 36,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  bigSquare: { fontSize: 30 },
  aside: { fontSize: 13.5, fontWeight: "700" },
  muted: { color: colors.muted },
  dates: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: 22,
  },
  date: { color: colors.muted, fontSize: 11.5 },
  datesTouching: { justifyContent: "center" },
  pill: {
    backgroundColor: colors.text,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  pillText: { color: colors.background, fontSize: 12.5, fontWeight: "800" },
  tiles: { flexDirection: "row", gap: space.sm, marginTop: space.xs },
  tile: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radius.sm,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  tileLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  tileValue: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    marginTop: 1,
  },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
  who: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700", flexShrink: 1 },
  place: { color: colors.muted, fontSize: 12, marginTop: 1, marginLeft: 15 },
  first: { color: colors.accent, fontWeight: "700" },
  total: { width: TOTAL_W, alignItems: "flex-end" },
  totalText: {
    color: colors.text,
    fontSize: 15.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  sub: { color: colors.muted, fontSize: 11.5 },
  win: { color: colors.win },
  loss: { color: colors.loss },
});
