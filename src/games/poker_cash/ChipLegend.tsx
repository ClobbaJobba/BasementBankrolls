import { StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { colors, space } from '../../ui/theme';
import { byValue, chipColor, describeChips, type PokerChip } from './chips';

/** The game's chips in one wrapping row: a coloured dot and what each colour is worth. */
export function ChipLegend({ chips, currency }: { chips: PokerChip[]; currency: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`Chips: ${describeChips(chips, currency)}`}>
      {byValue(chips).map((chip) => (
        <View key={chip.color} style={styles.item}>
          <View style={[styles.dot, { backgroundColor: chipColor(chip.color).hex }]} />
          <Text style={styles.text}>{formatMoney(chip.valueCents, currency)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: colors.border },
  text: { color: colors.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
});
