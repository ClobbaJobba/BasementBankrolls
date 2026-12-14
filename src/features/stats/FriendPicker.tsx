import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { PersonSummary } from '../../api/people';
import { Button } from '../../ui/Button';
import { colors, radius, space } from '../../ui/theme';
import { MAX_FRIENDS, slotStyle, type ComparedFriend } from './bankrollGraph';

interface Props {
  visible: boolean;
  friends: PersonSummary[];
  selected: ComparedFriend[];
  onToggle(friend: { id: string; name: string }): void;
  onClose(): void;
}

/** A sheet that slides up to pick up to 4 friends for the All graph. A picked friend shows their line colour. */
export function FriendPicker({ visible, friends, selected, onToggle, onClose }: Props) {
  const full = selected.length >= MAX_FRIENDS;
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.sheet} edges={['bottom']}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            Compare with friends
          </Text>
          <Text style={styles.hint}>
            {friends.length === 0
              ? 'Add friends on the Account tab to compare bankrolls.'
              : full
                ? 'That’s the most: 4 friends at once. Untick someone to swap.'
                : `Pick up to ${MAX_FRIENDS}.`}
          </Text>
        </View>
        <FlatList
          data={friends}
          keyExtractor={(f) => f.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const pick = selected.find((s) => s.id === item.id);
            const disabled = !pick && full;
            return (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel={item.displayName}
                accessibilityState={{ checked: !!pick, disabled }}
                onPress={disabled ? undefined : () => onToggle({ id: item.id, name: item.displayName })}
                style={[styles.row, disabled && styles.disabled]}
              >
                <View style={[styles.box, pick ? { backgroundColor: slotStyle(pick.slot).color, borderColor: slotStyle(pick.slot).color } : null]}>
                  {pick ? <Text style={styles.tick}>✓</Text> : null}
                </View>
                <View style={styles.names}>
                  <Text style={styles.name}>{item.displayName}</Text>
                  <Text style={styles.username}>@{item.username}</Text>
                </View>
              </Pressable>
            );
          }}
        />
        <View style={styles.footer}>
          <Button title="Done" onPress={onClose} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  header: { padding: space.md, gap: space.xs },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  hint: { color: colors.muted, fontSize: 14 },
  list: { paddingHorizontal: space.md, gap: space.sm },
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
  disabled: { opacity: 0.4 },
  box: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tick: { color: colors.background, fontWeight: '900' },
  names: { flex: 1 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  username: { color: colors.muted, fontSize: 13 },
  footer: { padding: space.md },
});
