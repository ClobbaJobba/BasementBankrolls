import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '../../ui/theme';

/** The gold Manage button in a group's header, for owners and admins, with a count of what's waiting. */
export function ManageButton({ waiting, onPress }: { waiting: number; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={waiting > 0 ? `Manage group, ${waiting} waiting` : 'Manage group'}
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Text style={styles.text}>Manage</Text>
      {waiting > 0 ? (
        <View style={styles.count}>
          <Text style={styles.countText}>{waiting > 9 ? '9+' : String(waiting)}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.accent },
  pressed: { opacity: 0.6 },
  text: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  count: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  countText: { color: colors.background, fontSize: 11, fontWeight: '800' },
});
