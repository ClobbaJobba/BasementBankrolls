import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { colors, radius, space } from '../../ui/theme';

/** Someone you can put on the graph. */
export interface PickablePlayer {
  key: string;
  name: string;
  username?: string;
  avatarPath?: string | null;
  /** Their line colour while they're on the graph. */
  color?: string;
}

interface Props {
  /** The button's word: "Players" or "Friends". */
  label: string;
  /** The sheet's title. */
  title: string;
  players: PickablePlayer[];
  /** The keys on the graph. */
  selected: string[];
  onToggle(key: string): void;
  /** Adds a "Show everyone" row at the top (group graphs). */
  onSelectAll?: () => void;
  /** The most that can be ticked at once (friends). */
  max?: number;
  /** Shown when there's nobody to pick. */
  emptyText: string;
  open: boolean;
  onOpenChange(open: boolean): void;
}

/** What the button says: "Everyone", "Nobody", "Pick friends", one name, or "3 friends". */
export function pickerText(label: string, players: PickablePlayer[], selected: string[], everyone: boolean): string {
  if (everyone && players.length > 0 && selected.length === players.length) return 'Everyone';
  if (selected.length === 0) return everyone ? 'Nobody' : `Pick ${label.toLowerCase()}`;
  if (selected.length === 1) return players.find((p) => p.key === selected[0])?.name ?? label;
  return `${selected.length} ${label.toLowerCase()}`;
}

/**
 * A button like the game-type menu that opens a sheet of people, each shown the way the
 * Account tab shows them (picture, display name, @username). Tick someone to put their line
 * on the graph; a ticked box takes their line colour.
 */
export function PlayerPicker({ label, title, players, selected, onToggle, onSelectAll, max, emptyText, open, onOpenChange }: Props) {
  const full = max !== undefined && selected.length >= max;
  const everyone = !!onSelectAll;
  const allOn = players.length > 0 && selected.length === players.length;
  const text = pickerText(label, players, selected, everyone);
  const active = selected.length > 0 && !(everyone && allOn);
  const hint =
    players.length === 0
      ? emptyText
      : max !== undefined
        ? full
          ? `That’s the most: ${max} at once. Untick someone to swap.`
          : `Pick up to ${max}.`
        : 'Untick someone to take them off the graph.';

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${text}`}
        onPress={() => onOpenChange(true)}
        style={[styles.button, active && styles.active]}
      >
        <Text style={[styles.buttonText, active && styles.activeText]} numberOfLines={1}>
          {text}
        </Text>
        <Text style={[styles.caret, active && styles.activeText]}>▾</Text>
      </Pressable>
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onOpenChange(false)}>
        <SafeAreaView style={styles.sheet} edges={['bottom']}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Text style={styles.hint}>{hint}</Text>
          </View>
          <FlatList
            data={players}
            keyExtractor={(p) => p.key}
            contentContainerStyle={styles.list}
            ListHeaderComponent={
              onSelectAll && players.length > 1 ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel="Show everyone"
                  accessibilityState={{ checked: allOn }}
                  onPress={onSelectAll}
                  style={[styles.row, styles.allRow]}
                >
                  <View style={[styles.box, allOn && styles.boxOn]}>{allOn ? <Text style={styles.tick}>✓</Text> : null}</View>
                  <Text style={styles.name}>Show everyone</Text>
                </Pressable>
              ) : undefined
            }
            renderItem={({ item }) => {
              const checked = selected.includes(item.key);
              const disabled = !checked && full;
              return (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={item.name}
                  accessibilityState={{ checked, disabled }}
                  onPress={disabled ? undefined : () => onToggle(item.key)}
                  style={[styles.row, disabled && styles.disabled]}
                >
                  <View style={[styles.box, checked && { backgroundColor: item.color ?? colors.accent, borderColor: item.color ?? colors.accent }]}>
                    {checked ? <Text style={styles.tick}>✓</Text> : null}
                  </View>
                  <Avatar name={item.name} path={item.avatarPath} size={40} />
                  <View style={styles.names}>
                    <Text style={styles.name} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {item.username ? <Text style={styles.username}>@{item.username}</Text> : null}
                  </View>
                </Pressable>
              );
            }}
          />
          <View style={styles.footer}>
            <Button title="Done" onPress={() => onOpenChange(false)} />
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
  allRow: { marginBottom: space.sm },
  disabled: { opacity: 0.4 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tick: { color: colors.background, fontWeight: '900' },
  names: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 17, fontWeight: '600' },
  username: { color: colors.muted, fontSize: 14 },
  footer: { padding: space.md },
});
