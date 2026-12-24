import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';

import { listGroupMembers } from '../../api/groups';
import { toApiError } from '../../api/rpc';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Pill } from '../../ui/Pill';
import { colors, radius, space } from '../../ui/theme';

/**
 * Where the host picks co-hosts for a live session: everyone in the group, with Add or
 * Remove. A co-host doesn't have to be playing. Mount it only while it's open: it loads the
 * members when it mounts.
 */
export function CohostSheet({
  groupId,
  hostId,
  cohostIds,
  onSet,
  onClose,
}: {
  groupId: string;
  hostId: string | null;
  cohostIds: string[];
  /** Adds or removes a co-host; rejects with the database's error if it can't. */
  onSet(userId: string, on: boolean): Promise<void>;
  onClose(): void;
}) {
  const members = useAsync(() => listGroupMembers(groupId), [groupId]);
  const [working, setWorking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const others = (members.data ?? []).filter((m) => m.userId !== hostId);

  async function set(userId: string, on: boolean) {
    setWorking(userId);
    setProblem(null);
    try {
      await onSet(userId, on);
    } catch (e) {
      setProblem(
        toApiError(e).code === 'invalid_user'
          ? 'They have left the group, so they can’t co-host.'
          : 'Couldn’t save that. Check your connection and try again.',
      );
    } finally {
      setWorking(null);
    }
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          Co-hosts
        </Text>
        <Text style={styles.message}>
          A co-host can add and approve everyone’s numbers, seat guests and see the bank for this session. They can’t approve their own numbers, and
          only you can end the session or hand it over.
        </Text>
        {members.loading && !members.data ? <Text style={styles.message}>Loading the group…</Text> : null}
        {!members.loading && !members.data ? <Text style={styles.message}>Couldn’t load the group. Close this and try again.</Text> : null}
        {members.data && others.length === 0 ? <Text style={styles.message}>Nobody else is in this group yet.</Text> : null}
        {others.length > 0 ? (
          <View style={styles.card}>
            {others.map((m, i) => {
              const on = cohostIds.includes(m.userId);
              return (
                <View key={m.userId} style={[styles.row, i > 0 && styles.divider]}>
                  <Avatar name={m.displayName} path={m.avatarUrl} size={36} />
                  <Text style={styles.name}>{m.displayName}</Text>
                  <Pill
                    title={on ? 'Remove' : 'Add'}
                    primary={!on}
                    busy={working === m.userId}
                    onPress={() => void set(m.userId, !on)}
                    label={on ? `Remove ${m.displayName} as a co-host` : `Make ${m.displayName} a co-host`}
                  />
                </View>
              );
            })}
          </View>
        ) : null}
        {problem ? <Text style={styles.error}>{problem}</Text> : null}
        <Button title="Done" variant="secondary" onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
  title: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: space.sm },
  message: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.md - 2,
    paddingVertical: space.xs,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  name: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 14 },
});
