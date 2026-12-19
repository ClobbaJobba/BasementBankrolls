import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar } from './Avatar';
import { Pill } from './Pill';
import { colors, radius, space } from './theme';

export interface ShareInboxItem {
  id: string;
  /** What was shared, e.g. the preset's or stack's name. */
  name: string;
  fromName: string;
  /** Who first made it, when that's someone other than the sender. */
  createdByName?: string | null;
  /** One grey line on what it is, e.g. the stakes. */
  detail?: string;
  /** Anything to show under the row, e.g. the chips. */
  extra?: ReactNode;
  onAdd(): void;
  onDismiss(): void;
}

/**
 * Things friends shared with you, waiting in a gold-edged card at the top of a list: who sent
 * each, what it is, and Add / ✕. Used by Game Presets and Chip Denominations.
 */
export function ShareInbox({ items }: { items: ShareInboxItem[] }) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{`Shared with you · ${items.length}`}</Text>
      {items.map((it, i) => (
        <View key={it.id} style={[styles.item, i > 0 && styles.divider]}>
          <View style={styles.row}>
            <Avatar name={it.fromName} size={38} />
            <View style={styles.flex}>
              <Text style={styles.name}>{it.name}</Text>
              <Text style={styles.detail}>
                {it.createdByName && it.createdByName !== it.fromName ? `From ${it.fromName} · created by ${it.createdByName}` : `From ${it.fromName}`}
              </Text>
              {it.detail ? <Text style={styles.detail}>{it.detail}</Text> : null}
            </View>
            <Pill title="Add" primary onPress={it.onAdd} label={`Add ${it.name}`} />
            <Pill title="✕" onPress={it.onDismiss} label={`Dismiss ${it.name}`} />
          </View>
          {it.extra}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#5A4A1E',
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 4,
  },
  title: { color: colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
  item: { paddingVertical: space.sm + 2, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4 },
  flex: { flex: 1, minWidth: 0 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  detail: { color: colors.muted, fontSize: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
