import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';

import { listFriends, type PersonSummary } from '../../api/people';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors } from '../../ui/theme';
import { Body } from '../../ui/Title';

/** Pick friends to send something to (a preset or a chip stack). */
export function ShareWithFriends({
  title,
  intro,
  sentText,
  onSend,
  onDone,
}: {
  title: string;
  intro: string;
  /** Shown once it's sent. */
  sentText: string;
  onSend(friendIds: string[]): Promise<unknown>;
  onDone(): void;
}) {
  const friends = useAsync(() => listFriends(), []);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const toggle = (f: PersonSummary) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(f.id)) next.delete(f.id);
      else next.add(f.id);
      return next;
    });

  async function send() {
    setBusy(true);
    try {
      await onSend([...picked]);
      Alert.alert('Shared', sentText);
      onDone();
    } catch {
      Alert.alert("Couldn't share it", 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (friends.loading && !friends.data) return <Loading />;
  if (!friends.data) return <ErrorView onRetry={friends.reload} />;

  return (
    <Screen scroll>
      <Stack.Screen options={{ title }} />
      <Text style={styles.muted}>{intro}</Text>
      {friends.data.length === 0 ? <Body muted>Friends are people you follow who follow you back. Follow people from their profiles.</Body> : null}
      {friends.data.map((f) => (
        <Card key={f.id} onPress={() => toggle(f)} label={`${picked.has(f.id) ? 'Unselect' : 'Select'} ${f.displayName}`}>
          <Row left={f.displayName} sub={`@${f.username}`} right={picked.has(f.id) ? '✓' : ''} />
        </Card>
      ))}
      <Button title={picked.size > 1 ? `Send to ${picked.size} friends` : 'Send'} onPress={send} busy={busy} disabled={picked.size === 0} />
      <Button title="Cancel" variant="secondary" onPress={onDone} />
    </Screen>
  );
}

const styles = StyleSheet.create({ muted: { color: colors.muted } });
