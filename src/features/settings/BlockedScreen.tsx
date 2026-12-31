import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { listBlockedPeople, unblockUser } from '../../api/account';
import { useAsync } from '../../lib/useAsync';
import { EmptyState } from '../../ui/EmptyState';
import { PersonCard } from '../../ui/PersonRow';
import { Pill } from '../../ui/Pill';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';

/** Everyone you've blocked (route /blocked, from Settings), each with Unblock. */
export function BlockedScreen() {
  const people = useAsync(listBlockedPeople, []);
  const [busy, setBusy] = useState<string | null>(null);

  if (people.loading && !people.data) return <Loading />;
  if (!people.data) return <ErrorView onRetry={people.reload} />;

  async function unblock(id: string) {
    setBusy(id);
    try {
      await unblockUser(id);
      await people.reload();
    } catch {
      Alert.alert("Couldn't unblock them", 'Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen scroll>
      {people.data.length === 0 ? (
        <EmptyState emoji="👍" title="Nobody blocked" text="Block someone from their profile, or by long-pressing their comment." />
      ) : (
        <PersonCard>
          {people.data.map((p, i) => (
            <View key={p.id} style={[styles.row, i > 0 && styles.divider]}>
              <Text style={styles.name} numberOfLines={1}>{`@${p.username}`}</Text>
              <Pill title="Unblock" label={`Unblock @${p.username}`} busy={busy === p.id} onPress={() => void unblock(p.id)} />
            </View>
          ))}
        </PersonCard>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 4 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  name: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '600' },
});
