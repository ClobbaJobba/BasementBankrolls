import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from './Button';
import { colors, radius, space } from './theme';

export interface DropdownOption {
  key: string;
  label: string;
  /** Small grey text under the label. */
  hint?: string;
}

interface Props {
  /** The button's text when nothing is picked ("Game types"). */
  label: string;
  /** The sheet's title. Defaults to the label. */
  title?: string;
  options: DropdownOption[];
  /** The picked keys. Empty means "all". */
  selected: string[];
  onChange(selected: string[]): void;
  /** Pick one at a time (the sheet closes on a tap) instead of ticking several. */
  single?: boolean;
  /** Text for the "everything" row at the top; leave out for none (single pickers that must pick one). */
  allLabel?: string;
  /** The button's text when nothing is picked, if not the label ("All logs"). */
  emptyText?: string;
}

/** What the button says: the label, the one picked option, or "Label (3)". */
export function dropdownText(label: string, options: DropdownOption[], selected: string[], emptyText = label): string {
  if (selected.length === 0) return emptyText;
  if (selected.length === 1) return options.find((o) => o.key === selected[0])?.label ?? label;
  return `${label} (${selected.length})`;
}

/** A filter button that opens a sheet of options to tick. Gold outline when something is picked. */
export function Dropdown({ label, title, options, selected, onChange, single, allLabel, emptyText }: Props) {
  const [open, setOpen] = useState(false);
  const active = selected.length > 0 && !(single && !allLabel);
  const toggle = (key: string) => {
    if (single) {
      onChange([key]);
      setOpen(false);
      return;
    }
    onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${dropdownText(label, options, selected, emptyText)}`}
        onPress={() => setOpen(true)}
        style={[styles.button, active && styles.active]}
      >
        <Text style={[styles.buttonText, active && styles.activeText]} numberOfLines={1}>
          {dropdownText(label, options, selected, emptyText)}
        </Text>
        <Text style={[styles.caret, active && styles.activeText]}>▾</Text>
      </Pressable>
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.sheet} edges={['bottom']}>
          <Text style={styles.title} accessibilityRole="header">
            {title ?? label}
          </Text>
          <FlatList
            data={allLabel ? [{ key: '', label: allLabel }, ...options] : options}
            keyExtractor={(o) => o.key || '__all'}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => {
              const checked = item.key === '' ? selected.length === 0 : selected.includes(item.key);
              return (
                <Pressable
                  accessibilityRole={single ? 'radio' : 'checkbox'}
                  accessibilityLabel={item.label}
                  accessibilityState={{ checked }}
                  onPress={() => {
                    if (item.key === '') {
                      onChange([]);
                      if (single) setOpen(false);
                    } else toggle(item.key);
                  }}
                  style={styles.row}
                >
                  <View style={[styles.box, single && styles.radio, checked && styles.boxOn]}>
                    {checked ? <Text style={styles.tick}>✓</Text> : null}
                  </View>
                  <View style={styles.names}>
                    <Text style={styles.name}>{item.label}</Text>
                    {item.hint ? <Text style={styles.hint}>{item.hint}</Text> : null}
                  </View>
                </Pressable>
              );
            }}
          />
          <View style={styles.footer}>
            <Button title="Done" onPress={() => setOpen(false)} />
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexShrink: 1,
  },
  active: { borderColor: colors.accent },
  buttonText: { color: colors.text, fontWeight: '600', flexShrink: 1 },
  activeText: { color: colors.accent },
  caret: { color: colors.muted, fontSize: 12 },
  sheet: { flex: 1, backgroundColor: colors.background },
  title: { color: colors.text, fontSize: 22, fontWeight: '800', padding: space.md },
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
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  radio: { borderRadius: 12 },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tick: { color: colors.background, fontWeight: '900' },
  names: { flex: 1 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 13 },
  footer: { padding: space.md },
});
