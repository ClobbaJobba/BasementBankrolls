import { useEffect, useState } from 'react';
import { Alert, AppState, Linking, StyleSheet, Switch, Text, View } from 'react-native';

import { getMutedPush, PUSH_KINDS, setMutedPush, type PushKind } from '../../api/push';
import { askForPush, getPushStatus, type PushStatus } from '../../lib/push';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { colors, space } from '../../ui/theme';
import { Body } from '../../ui/Title';

const KIND_TEXT: Record<PushKind, { label: string; detail: string }> = {
  nights: { label: 'Game nights', detail: 'Invites, new times, games called off and seats opening up' },
  live: { label: 'Live games', detail: 'Buy-ins and cash-outs to approve, and the bank or host changing hands' },
  debts: { label: 'Debts', detail: 'What you owe after a game, reminders and payments to confirm' },
  people: { label: 'Requests', detail: 'People asking to follow you or join your groups, and groups that let you in' },
};

/** The Notifications part of Settings: turn them on, then a switch for each kind. Nothing where they can't work (Expo Go). */
export function NotificationSettings() {
  const [status, setStatus] = useState<PushStatus>('unavailable');
  useEffect(() => {
    const check = () => void getPushStatus().then(setStatus, () => undefined);
    check();
    // They may be back from iPhone Settings.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);

  if (status === 'unavailable') return null;
  return (
    <>
      <SectionTitle>Notifications</SectionTitle>
      {status === 'ask' ? <Button title="Turn on notifications" onPress={() => void askForPush().then(setStatus, () => undefined)} /> : null}
      {status === 'off' ? (
        <>
          <Body muted>{"They're off for Basement Poker in your iPhone's Settings."}</Body>
          <Button title="Open iPhone Settings" variant="secondary" onPress={() => void Linking.openSettings()} />
        </>
      ) : null}
      {status === 'on' ? <KindSwitches /> : null}
    </>
  );
}

function KindSwitches() {
  const saved = useAsync(getMutedPush, []);
  const [changed, setChanged] = useState<PushKind[] | null>(null);
  const [saving, setSaving] = useState(false);
  const muted = changed ?? saved.data;
  if (!muted) return saved.error ? <Button title="Couldn't load these. Try again" variant="secondary" onPress={() => void saved.reload()} /> : null;

  async function set(kind: PushKind, on: boolean) {
    if (!muted) return;
    const next = on ? muted.filter((k) => k !== kind) : [...muted, kind];
    setChanged(next);
    setSaving(true);
    try {
      await setMutedPush(next);
    } catch {
      setChanged(muted);
      Alert.alert("Couldn't change that", 'Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return PUSH_KINDS.map((k) => (
    <View key={k} style={styles.line}>
      <View style={styles.text}>
        <Text style={styles.label}>{KIND_TEXT[k].label}</Text>
        <Text style={styles.detail}>{KIND_TEXT[k].detail}</Text>
      </View>
      <Switch value={!muted.includes(k)} disabled={saving} onValueChange={(on) => void set(k, on)} accessibilityLabel={KIND_TEXT[k].label} />
    </View>
  ));
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  text: { flex: 1, gap: 2 },
  label: { color: colors.text, fontSize: 16 },
  detail: { color: colors.muted, fontSize: 13 },
});
