import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, space } from './theme';

/** A row for a FormGroup with − and + around a value, for small whole numbers. */
export function StepperRow({ label, value, onLess, onMore }: { label: string; value: string; onLess?: () => void; onMore?: () => void }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Step glyph="−" label={`Fewer ${label.toLowerCase()}`} onPress={onLess} />
      <Text style={styles.value} accessibilityLabel={`${label}: ${value}`} accessibilityLiveRegion="polite">
        {value}
      </Text>
      <Step glyph="+" label={`More ${label.toLowerCase()}`} onPress={onMore} />
    </View>
  );
}

/** One round button. Without an onPress it's dim: that's as far as the value goes. */
function Step({ glyph, label, onPress }: { glyph: string; label: string; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.step, !onPress && styles.off, pressed && styles.pressed]}
    >
      <Text style={styles.glyph}>{glyph}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  label: { flex: 1, color: colors.text, fontSize: 16 },
  value: { minWidth: 64, textAlign: 'center', color: colors.text, fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  step: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  glyph: { color: colors.accent, fontSize: 20, lineHeight: 24, fontWeight: '700' },
  off: { opacity: 0.35 },
  pressed: { opacity: 0.6 },
});
