import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from './theme';

/** A row of tabs in one rounded track (like iOS's segmented control). The picked one is gold. */
export function SegmentedTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  format,
}: {
  label: string;
  tabs: readonly T[];
  value: T;
  onChange(value: T): void;
  format?: (value: T) => string;
}) {
  return (
    <View style={styles.track} accessibilityRole="tablist" accessibilityLabel={label}>
      {tabs.map((t) => {
        const selected = t === value;
        return (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityLabel={format ? format(t) : t}
            accessibilityState={{ selected }}
            onPress={() => onChange(t)}
            style={[styles.tab, selected && styles.selected]}
          >
            <Text style={[styles.text, selected && styles.selectedText]} numberOfLines={1} adjustsFontSizeToFit>
              {format ? format(t) : t}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: 3,
    gap: 3,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tab: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: radius.sm },
  selected: { backgroundColor: colors.accent },
  text: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  selectedText: { color: colors.background },
});
