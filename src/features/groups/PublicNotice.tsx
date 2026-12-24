import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';

import { publicGroupSeen, setGroupOnProfile } from '../../api/groupPage';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { colors } from '../../ui/theme';

/** Tells a member, once, that the group is public now, and lets them keep their own stats off its page. */
export function PublicNotice({ groupId, name, onDone }: { groupId: string; name: string; onDone(): Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  async function answer(hide: boolean) {
    setBusy(true);
    try {
      if (hide) await setGroupOnProfile(groupId, false);
      await publicGroupSeen(groupId);
      await onDone();
    } catch {
      Alert.alert('Something went wrong', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Text style={styles.title}>{`${name} is public now`}</Text>
      <Text style={styles.text}>
        Anyone can see the photos, results and comments from nights that start from now on. Older nights, live games, addresses, the bank and debts stay in the group. If your profile is private, your
        stats stay hidden there and people only see your username.
      </Text>
      <Button title="Got it" busy={busy} onPress={() => void answer(false)} />
      <Button title="Hide my stats" variant="secondary" disabled={busy} onPress={() => void answer(true)} />
      <Text style={styles.note}>You can change this any time under Privacy.</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 17, fontWeight: '700' },
  text: { color: colors.text, fontSize: 15, lineHeight: 21 },
  note: { color: colors.muted, fontSize: 13 },
});
