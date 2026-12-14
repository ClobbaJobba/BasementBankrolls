import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { PersonSummary } from '../../api/people';
import { colors, radius, space } from '../../ui/theme';
import { FRIEND_SLOTS, MAX_FRIENDS, type ComparedFriend } from './bankrollGraph';

interface Props {
  friends: PersonSummary[];
  selected: ComparedFriend[];
  onToggle(friend: { id: string; name: string }): void;
}

/** Pick up to 4 friends to put on the graph beside you. A picked friend's pill takes their line colour. */
export function CompareFriends({ friends, selected, onToggle }: Props) {
  const full = selected.length >= MAX_FRIENDS;
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Compare with friends</Text>
      {friends.length === 0 ? (
        <Text style={styles.hint}>Add friends on the Account tab to compare bankrolls.</Text>
      ) : (
        <>
          <View style={styles.row}>
            {friends.map((f) => {
              const pick = selected.find((s) => s.id === f.id);
              const color = pick ? FRIEND_SLOTS[pick.slot].color : undefined;
              const disabled = !pick && full;
              return (
                <Pressable
                  key={f.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={f.displayName}
                  accessibilityState={{ checked: !!pick, disabled }}
                  onPress={disabled ? undefined : () => onToggle({ id: f.id, name: f.displayName })}
                  style={[styles.chip, color ? { backgroundColor: color, borderColor: color } : null, disabled && styles.disabled]}
                >
                  <Text style={[styles.text, pick && styles.selectedText]}>{f.displayName}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.hint}>{full ? 'That’s the most: 4 friends at once.' : 'Pick up to 4.'}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  label: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  disabled: { opacity: 0.4 },
  text: { color: colors.text, fontWeight: '600' },
  selectedText: { color: colors.background },
  hint: { color: colors.muted, fontSize: 13 },
});
