import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from './theme';

export interface PickOption<T extends string> {
  value: T;
  title: string;
  /** A muted line under the title, e.g. a preset's stakes. */
  detail?: string | null;
  /** Shown on the right, e.g. a Bank badge. */
  right?: ReactNode;
  /** Shown under the detail, e.g. the stack's chips. */
  extra?: ReactNode;
}

/** A card of options with a round radio on each, one picked at a time (like the Start a session lists). */
export function PickList<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: PickOption<T>[];
  value: T;
  onChange(value: T): void;
}) {
  return (
    <View style={styles.card} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={o.title}
            accessibilityState={{ selected, checked: selected }}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && styles.pressed]}
          >
            <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.dot} /> : null}</View>
            <View style={styles.body}>
              <Text style={[styles.title, selected && styles.titleOn]}>{o.title}</Text>
              {o.detail ? <Text style={styles.detail}>{o.detail}</Text> : null}
              {o.extra}
            </View>
            {o.right}
          </Pressable>
        );
      })}
    </View>
  );
}

/** A dashed gold button that stands in for an empty list, e.g. "+ Make a preset". */
export function PickListAdd({ title, onPress }: { title: string; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.add, pressed && styles.pressed]}
    >
      <Text style={styles.addText}>{`+ ${title}`}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.md - 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: space.sm + 4 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#3A5143', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.accent },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  body: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 16, fontWeight: '600' },
  titleOn: { fontWeight: '700' },
  detail: { color: colors.muted, fontSize: 13 },
  add: { borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: '#3A5143', paddingVertical: space.sm + 4, alignItems: 'center' },
  addText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
