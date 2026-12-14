import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '../../ui/theme';
import type { GraphPerson } from './bankrollGraph';

interface Props {
  people: GraphPerson[];
  hidden: ReadonlySet<string>;
  onToggle(key: string): void;
  onShowAll(): void;
}

/** Everyone on a group's graph, as pills in their line colour. Tap one to hide or show their line. */
export function PeopleToggles({ people, hidden, onToggle, onShowAll }: Props) {
  if (people.length === 0) return null;
  const anyHidden = people.some((p) => hidden.has(p.key));
  return (
    <View style={styles.wrap}>
      <View style={styles.top}>
        <Text style={styles.label}>On the graph · tap to hide or show</Text>
        {anyHidden ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Show everyone" onPress={onShowAll} hitSlop={8}>
            <Text style={styles.link}>Show everyone</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.row}>
        {people.map((p) => {
          const shown = !hidden.has(p.key);
          return (
            <Pressable
              key={p.key}
              accessibilityRole="checkbox"
              accessibilityLabel={p.name}
              accessibilityState={{ checked: shown }}
              onPress={() => onToggle(p.key)}
              style={[styles.chip, shown ? { borderColor: p.color } : styles.hiddenChip]}
            >
              <View style={[styles.dot, { backgroundColor: shown ? p.color : 'transparent', borderColor: p.color }]} />
              <Text style={[styles.text, !shown && styles.hiddenText]}>{p.name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  link: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    backgroundColor: colors.surface,
  },
  hiddenChip: { borderColor: colors.border, opacity: 0.6 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5 },
  text: { color: colors.text, fontWeight: '600' },
  hiddenText: { color: colors.muted, textDecorationLine: 'line-through' },
});
