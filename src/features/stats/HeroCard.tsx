import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { ActionSheetIOS, Alert, StyleSheet, Text, View } from 'react-native';

import { formatMoney, moneyTone } from '../../lib/money';
import { captureImage, saveToPhotos, sendImage, SHARE_IMAGE, SQUARE_IMAGE } from '../../lib/shareImage';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { colors, radius, space } from '../../ui/theme';
import { Sparkline } from './Sparkline';
import { useCountUp } from './useCountUp';
import type { StatsSummary } from './statsSummary';

/** Fewer sessions than this and Overview asks you to log more before showing trends. */
export const TREND_MIN_SESSIONS = 3;

export interface HeroWho {
  name: string;
  avatarPath?: string | null;
  /** The time frame, on the gold badge ("All time", "Last 30 days"). */
  badge: string;
  /** Game type and logs, e.g. "All game types · All groups". */
  detail: string;
}

/** The shared pictures, in points; captured at 3x so they come out 1080 pixels wide. */
const SHAPES = {
  tall: { points: { width: SHARE_IMAGE.width / 3, height: SHARE_IMAGE.height / 3 }, pixels: SHARE_IMAGE },
  square: { points: { width: SQUARE_IMAGE.width / 3, height: SQUARE_IMAGE.height / 3 }, pixels: SQUARE_IMAGE },
} as const;
type Shape = keyof typeof SHAPES;

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * The Overview card, styled like a feed post: your picture with a gold ring, your name with the
 * time frame on a gold badge, your net big, a sparkline, and the feed's dark scoreboard rows.
 * The share icon sends it as a picture (tall for stories, square for group chats) or saves it.
 */
export function HeroCard({ s, who }: { s: StatsSummary; who: HeroWho }) {
  const view = useRef<ComponentRef<typeof View>>(null);
  const [shape, setShape] = useState<Shape | null>(null);

  async function make(next: Shape, save: boolean) {
    setShape(next);
    try {
      await nextFrame();
      await nextFrame();
      const uri = await captureImage(view, SHAPES[next].pixels, 'basement-bankrolls-stats');
      if (!save) {
        await sendImage(uri, 'Send stats');
      } else if ((await saveToPhotos(uri)) === 'saved') {
        Alert.alert('Saved to Photos');
      } else {
        Alert.alert('Can’t save to Photos', 'Allow Basement Bankrolls to add photos in the iPhone Settings app, then try again.');
      }
    } catch {
      Alert.alert(save ? 'Couldn’t save your stats' : 'Couldn’t send your stats', 'Please try again.');
    } finally {
      setShape(null);
    }
  }

  const share = () => {
    if (shape) return;
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Share your stats', options: ['Send (tall, for stories)', 'Send (square, for group chats)', 'Save to Photos', 'Cancel'], cancelButtonIndex: 3 },
      (i) => {
        if (i === 0) void make('tall', false);
        else if (i === 1) void make('square', false);
        else if (i === 2) void make('tall', true);
      },
    );
  };

  const points = shape ? SHAPES[shape].points : null;
  return (
    <View style={styles.card}>
      <HeroBody s={s} who={who} onShare={share} />
      {points ? (
        // Drawn out of sight only while a picture is being made.
        <View ref={view} collapsable={false} style={[styles.offscreen, points]} pointerEvents="none" testID="stats-share-image">
          <Text style={styles.brand}>BASEMENT BANKROLLS</Text>
          <View style={styles.card}>
            <HeroBody s={s} who={who} big={shape === 'tall'} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function HeroBody({ s, who, onShare, big }: { s: StatsSummary; who: HeroWho; onShare?: () => void; big?: boolean }) {
  const money = (c: number) => formatMoney(c, s.currency, { sign: true });
  // The big number counts up on screen; the shared picture shows the real figure straight away.
  const counted = useCountUp(s.netCents, !big && !!onShare);
  const tone = (c: number | null) => {
    const t = c === null ? undefined : moneyTone(c);
    return t ? { color: colors[t] } : undefined;
  };
  const rows: { label: string; value: string; style?: object }[] = [
    { label: 'Sessions', value: String(s.sessions) },
    { label: 'Win rate', value: `${Math.round(s.winRate * 100)}%` },
    ...(s.hourlyCents === null ? [] : [{ label: 'Hourly', value: `${money(s.hourlyCents)}/hr`, style: tone(s.hourlyCents) }]),
    ...(s.biggestWinCents === null ? [] : [{ label: 'Best night', value: money(s.biggestWinCents), style: styles.gold }]),
  ];
  return (
    <>
      <View style={styles.head}>
        <View style={styles.ring}>
          <Avatar name={who.name} path={who.avatarPath} size={big ? 48 : 40} />
        </View>
        <View style={styles.headText}>
          <View style={styles.nameLine}>
            <Text style={[styles.name, big && styles.nameBig]} numberOfLines={1}>
              {who.name}
            </Text>
            <Text style={styles.badge}>{who.badge}</Text>
          </View>
          <Text style={styles.detail} numberOfLines={1}>
            {who.detail}
          </Text>
        </View>
        {onShare ? <IconButton symbol="square.and.arrow.up" fallback="⇪" label="Share your stats" onPress={onShare} size={20} tint={colors.muted} /> : null}
      </View>
      <Text style={styles.label}>{`Net profit · ${s.currency}`}</Text>
      <Text style={[styles.net, big && styles.netBig, tone(s.netCents)]} accessibilityLabel={`Net profit ${money(s.netCents)}`}>
        {money(counted)}
      </Text>
      {s.sessions < TREND_MIN_SESSIONS ? (
        <UnlockBody sessions={s.sessions} showButton={!big} />
      ) : (
        <>
          <Sparkline values={s.runningCents} height={big ? 64 : 44} />
          <View style={styles.board}>
        <Text style={[styles.label, styles.boardHead]}>This time frame</Text>
        {rows.map((r, i) => (
          <View key={r.label} style={[styles.row, i > 0 && styles.divider]}>
            <Text style={[styles.rowLabel, big && styles.rowBig]}>{r.label}</Text>
            <Text style={[styles.rowValue, big && styles.rowBig, r.style]}>{r.value}</Text>
          </View>
        ))}
          </View>
        </>
      )}
    </>
  );
}

/** Nothing logged in these filters yet: the unlock prompt on its own card. */
export function UnlockTrends() {
  return (
    <View style={styles.card}>
      <UnlockBody sessions={0} showButton />
    </View>
  );
}

/** Under 3 sessions a sparkline and win rate don't say much yet, so the card asks for more. */
function UnlockBody({ sessions, showButton }: { sessions: number; showButton: boolean }) {
  const shown = Math.min(sessions, TREND_MIN_SESSIONS);
  return (
    <View style={styles.empty}>
      {sessions === 0 ? (
        <Text style={styles.emoji} accessible={false}>
          🃏
        </Text>
      ) : null}
      <Text style={styles.emptyTitle}>Log a few more to unlock trends</Text>
      <Text style={styles.emptyText}>{`Your sparkline, win rate and hourly show up once you have ${TREND_MIN_SESSIONS} sessions here.`}</Text>
      <View style={styles.progress} accessible accessibilityLabel={`${shown} of ${TREND_MIN_SESSIONS} sessions`}>
        <View style={[styles.progressFill, { width: `${(shown / TREND_MIN_SESSIONS) * 100}%` }]} />
      </View>
      <Text style={styles.progressText}>{`${shown} of ${TREND_MIN_SESSIONS} sessions`}</Text>
      {showButton ? <Button title="Log a session" onPress={() => router.push('/log/new')} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: space.md,
    gap: space.xs,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, marginBottom: space.sm },
  ring: { borderWidth: 2, borderColor: colors.accent, borderRadius: 999, padding: 1 },
  headText: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  nameBig: { fontSize: 20 },
  badge: {
    color: colors.accent,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    overflow: 'hidden',
  },
  detail: { color: colors.muted, fontSize: 14 },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  net: { color: colors.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  netBig: { fontSize: 52 },
  board: { borderRadius: radius.sm, backgroundColor: colors.background, paddingHorizontal: space.sm + 2, paddingVertical: space.xs, marginTop: space.sm },
  boardHead: { paddingTop: space.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowLabel: { color: colors.text, fontSize: 15 },
  rowValue: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rowBig: { fontSize: 18 },
  gold: { color: colors.accent },
  offscreen: { position: 'absolute', left: -10000, top: 0, padding: 24, gap: space.md, justifyContent: 'center', backgroundColor: colors.background },
  brand: { color: colors.accent, fontSize: 13, fontWeight: '800', letterSpacing: 2 },
  empty: { alignItems: 'center', paddingVertical: space.md, gap: space.sm },
  emoji: { fontSize: 44 },
  emptyTitle: { color: colors.text, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: colors.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  progress: { alignSelf: 'stretch', height: 8, borderRadius: 4, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', marginHorizontal: space.sm },
  progressFill: { height: '100%', backgroundColor: colors.accent },
  progressText: { color: colors.muted, fontSize: 12, fontWeight: '600', marginBottom: space.sm },
});
