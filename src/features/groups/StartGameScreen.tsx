import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { liveGames, loggedGames } from '../../games/registry';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { colors, radius, space } from '../../ui/theme';

export interface StartGameOption {
  key: string;
  title: string;
  icon: string | null;
  /** Live: played as a session with a clock. Logged: entered after the fact. */
  live: boolean;
  route: (groupId: string) => string;
}

/** What Start a game offers: each game played live, then each game that's logged afterwards. */
export function startGameOptions(): StartGameOption[] {
  return [
    ...liveGames().map((g) => ({
      key: `live:${g.key}`,
      title: g.label,
      icon: g.icon ?? null,
      live: true,
      route: (id: string) => `/group/${id}/start/session?game=${g.key}`,
    })),
    ...loggedGames().map((g) => ({
      key: `log:${g.key}`,
      title: g.logEntry?.screenTitle ?? g.label,
      icon: g.icon ?? null,
      live: false,
      route: (id: string) => `/group/${id}/start/log/${g.key}`,
    })),
  ];
}

/**
 * The Start a game page (route /group/<id>/start), laid out like the Game type sheet on
 * Stats: one row per game, and tapping one goes straight on to setting it up.
 */
export function StartGameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen scroll footer={<Button title="Cancel" variant="secondary" onPress={() => router.back()} />}>
      {startGameOptions().map((o) => (
        <Pressable
          key={o.key}
          accessibilityRole="button"
          accessibilityLabel={o.title}
          onPress={() => router.push(o.route(id))}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          {o.icon ? <Text style={styles.icon}>{o.icon}</Text> : null}
          <Text style={styles.title}>{o.title}</Text>
          <Badge title={o.live ? 'Live' : 'Log it'} tone={o.live ? 'live' : 'muted'} />
          <Text style={styles.chev}>›</Text>
        </Pressable>
      ))}
      <View />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  icon: { fontSize: 24, color: colors.accent, width: 28, textAlign: 'center' },
  title: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '700' },
  chev: { color: colors.muted, fontSize: 22 },
  pressed: { opacity: 0.6 },
});
