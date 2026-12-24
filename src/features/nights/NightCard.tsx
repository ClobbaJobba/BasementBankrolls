import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { GameNight } from '../../api/nights';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ScoreBoard } from '../../ui/ScoreBoard';
import { colors, radius, space } from '../../ui/theme';
import { startNight } from './actions';
import { hostedBy, isToday, myAnswerText, nightDate, nightTime, seatsText, waitlistCount } from './nightText';

/** A game coming up. Tapping it opens the night; on the day, whoever runs it can start it right here. */
export function NightCard({ night, myId, showGroup = true }: { night: GameNight; myId: string | undefined; showGroup?: boolean }) {
  const [busy, setBusy] = useState(false);
  const at = new Date(night.startsAt);
  const hosting = !!myId && night.hostId === myId;
  const waiting = waitlistCount(night);
  const title = showGroup ? night.groupName : nightDate(night.startsAt);
  const line = [nightTime(night.startsAt), night.place, hosting ? null : hostedBy(night, myId)].filter(Boolean).join(' · ');
  return (
    <View style={styles.card}>
      {/* The button sits outside the tappable part, so VoiceOver can reach both. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[night.groupName, nightDate(night.startsAt), line, seatsText(night), `Your answer: ${myAnswerText(night)}`].join(', ')}
        onPress={() => router.push(`/night/${night.id}`)}
        style={({ pressed }) => [styles.open, pressed && styles.pressed]}
      >
      <View style={styles.head}>
        <View style={styles.date}>
          <Text style={styles.day}>{at.toLocaleDateString('en-US', { weekday: 'short' })}</Text>
          <Text style={styles.number}>{at.getDate()}</Text>
        </View>
        <View style={styles.names}>
          <View style={styles.nameLine}>
            <Text style={styles.name} numberOfLines={1}>
              {title}
            </Text>
            {hosting ? <Badge title="Hosting" /> : null}
          </View>
          <Text style={styles.line} numberOfLines={1}>
            {line}
          </Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </View>
      <ScoreBoard
        rows={[
          { label: 'Seats', value: waiting > 0 ? `${seatsText(night)} · ${waiting} waiting` : seatsText(night), tone: 'gold' },
          { label: 'Your answer', value: myAnswerText(night), tone: night.myAnswer === 'in' ? 'win' : undefined },
        ]}
      />
      </Pressable>
      {night.canManage && isToday(night.startsAt, new Date()) ? (
        <Button title="Start the game" busy={busy} onPress={() => startNight(night, setBusy)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.md, gap: space.sm + 4, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  open: { gap: space.sm + 4 },
  pressed: { opacity: 0.6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4 },
  date: { width: 48, alignItems: 'center', paddingVertical: 6, borderRadius: radius.sm, backgroundColor: colors.background },
  day: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  number: { color: colors.text, fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'] },
  names: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  line: { color: colors.muted, fontSize: 14 },
  chevron: { color: colors.muted, fontSize: 22 },
});
