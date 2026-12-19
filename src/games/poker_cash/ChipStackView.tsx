import { StyleSheet, Text, View } from 'react-native';

import { colors, space } from '../../ui/theme';
import { byValue, chipColor, type PokerChip } from './chips';

/** Chip colours dark enough to need white writing. */
const DARK = new Set(['blue', 'green', 'black', 'purple', 'gray']);

/** A chip's face value, short enough to fit on the chip: "0.10" is ".10", "5.00" is "5", "1,000.00" is "1K". */
export function chipFace(cents: number): string {
  if (cents >= 100_000 && cents % 100_000 === 0) return `${cents / 100_000}K`;
  if (cents % 100 === 0) return String(cents / 100);
  const text = (cents / 100).toFixed(2);
  return text.startsWith('0') ? text.slice(1) : text;
}

/**
 * A stack as real chips: one coloured chip per colour with its value on it, smallest first,
 * and how many the standard buy-in gets underneath ("×20"), when it has a count.
 */
export function ChipStackView({ chips, spread, small }: { chips: PokerChip[]; spread?: boolean; small?: boolean }) {
  const label = byValue(chips)
    .map((c) => `${c.standardCount ? `${c.standardCount} ` : ''}${chipColor(c.color).label.toLowerCase()} at ${(c.valueCents / 100).toFixed(2)}`)
    .join(', ');
  return (
    <View style={[styles.row, spread && styles.spread, small && styles.rowSmall]} accessible accessibilityLabel={`Chips: ${label}`}>
      {byValue(chips).map((chip) => (
        <View key={chip.color} style={[styles.item, small && styles.itemSmall]}>
          <View style={[styles.chip, { backgroundColor: chipColor(chip.color).hex }, !DARK.has(chip.color) && styles.chipLight, small && styles.chipSmall]}>
            <View style={[styles.inner, small && styles.innerSmall]}>
              <Text style={[styles.face, DARK.has(chip.color) && styles.faceLight, small && styles.faceSmall]} numberOfLines={1} adjustsFontSizeToFit>
                {chipFace(chip.valueCents)}
              </Text>
            </View>
          </View>
          {chip.standardCount ? <Text style={[styles.count, small && styles.countSmall]}>{`×${chip.standardCount}`}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  spread: { justifyContent: 'space-around' },
  item: { alignItems: 'center', gap: 4 },
  chip: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 3,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipLight: { borderColor: 'rgba(0,0,0,0.25)' },
  inner: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  face: { color: '#1B1B1B', fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  faceLight: { color: '#FFFFFF' },
  rowSmall: { gap: space.sm + 2 },
  itemSmall: { flexDirection: 'row', gap: 4 },
  chipSmall: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  innerSmall: { width: 15, height: 15, borderRadius: 8, paddingHorizontal: 0 },
  faceSmall: { fontSize: 7 },
  countSmall: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  count: { color: colors.text, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
