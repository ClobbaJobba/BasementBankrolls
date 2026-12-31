import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { askForPush, getPushStatus } from '../../lib/push';
import { Pill } from '../../ui/Pill';
import { colors, radius, space } from '../../ui/theme';

const ANSWERED = 'notifications-card-answered';

/**
 * Offers notifications on Games, once you're in a group. iOS only ever asks once, so this
 * explains what they're for first. Gone for good after either answer; Settings has them too.
 */
export function TurnOnNotifications() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([getPushStatus(), SecureStore.getItemAsync(ANSWERED)]).then(
      ([status, answered]) => active && setShow(status === 'ask' && !answered),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  if (!show) return null;

  function answer(yes: boolean) {
    setShow(false);
    SecureStore.setItemAsync(ANSWERED, 'yes').catch(() => undefined);
    if (yes) void askForPush().catch(() => undefined);
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Know when it needs you</Text>
      <Text style={styles.text}>Get a notification for game nights, buy-ins to approve, the bank changing hands and debts.</Text>
      <View style={styles.pair}>
        <Pill title="Turn on notifications" primary onPress={() => answer(true)} />
        <Pill title="Not now" onPress={() => answer(false)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.md, gap: space.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  text: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  pair: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
});
