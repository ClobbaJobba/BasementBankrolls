import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { colors, radius, space } from './theme';

interface Props {
  title: string;
  onPress(): void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  busy?: boolean;
  /** For a button sharing a row: less space at the sides, and the title stays on one line. */
  snug?: boolean;
}

export function Button({ title, onPress, variant = 'primary', disabled, busy, snug }: Props) {
  const inactive = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        snug && styles.snug,
        inactive && styles.inactive,
        pressed && !inactive && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={variant === 'primary' ? colors.background : colors.text} />
      ) : (
        <Text style={[styles.label, variant === 'primary' && styles.primaryLabel]} {...(snug ? { numberOfLines: 1, adjustsFontSizeToFit: true } : {})}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { paddingVertical: space.md, paddingHorizontal: space.lg, borderRadius: radius.md, alignItems: 'center' },
  snug: { paddingHorizontal: space.sm },
  // Every kind has a border, so buttons side by side are the same height.
  primary: { backgroundColor: colors.accent, borderWidth: 1, borderColor: colors.accent },
  secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  danger: { backgroundColor: colors.danger, borderWidth: 1, borderColor: colors.danger },
  inactive: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  label: { fontSize: 17, fontWeight: '600', color: colors.text },
  primaryLabel: { color: colors.background },
});
