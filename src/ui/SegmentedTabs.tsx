import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from './theme';

/** A row of tabs in one rounded track (like iOS's segmented control). The picked one is gold. */
export function SegmentedTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  format,
  byText,
}: {
  label: string;
  tabs: readonly T[];
  value: T;
  onChange(value: T): void;
  format?: (value: T) => string;
  /** Tabs share the row by how long their text is, so a longer one isn't squeezed (four tabs or more). */
  byText?: boolean;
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
            style={[styles.tab, byText && styles.textTab, selected && styles.selected]}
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
  textTab: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', paddingHorizontal: 6 },
  selected: { backgroundColor: colors.accent },
  text: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  selectedText: { color: colors.background },
});
