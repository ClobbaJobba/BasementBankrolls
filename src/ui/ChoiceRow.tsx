import { ActionSheetIOS, Pressable, StyleSheet, Text } from 'react-native';

import { colors, space } from './theme';

/** A settings row that opens a sheet of choices: the label on the left, the choice and ▾ on the right. Put it in a FormGroup. */
export function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onChange,
  format = (v) => v,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange(value: T): void;
  format?: (value: T) => string;
}) {
  function open() {
    const names = [...options.map(format), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: label, options: names, cancelButtonIndex: names.length - 1 }, (i) => {
      if (i < options.length) onChange(options[i]);
    });
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${format(value)}`}
      onPress={open}
      style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
    >
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{`${format(value)} ▾`}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  choice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm + 4 },
  pressed: { opacity: 0.6 },
  label: { color: colors.text, fontSize: 16, flexShrink: 1 },
  value: { color: colors.text, fontSize: 16, fontWeight: '600', textAlign: 'right' },
});
