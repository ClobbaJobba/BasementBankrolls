import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '../../ui/theme';
import { PAID_BY, paidByLabel, type PaidBy } from './bank';

/**
 * Which ways of paying a bank session accepts: any of cash, payment app and owing it, with
 * at least one on. Credit is the host's call each time, so it says what turning it on does.
 */
export function PaymentPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: readonly PaidBy[];
  onChange(value: PaidBy[]): void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {PAID_BY.map((p) => {
          const on = value.includes(p);
          // The last one can't be turned off: buy-ins have to be paid somehow.
          const off = disabled || (on && value.length === 1);
          return (
            <Pressable
              key={p}
              accessibilityRole="checkbox"
              accessibilityLabel={paidByLabel(p)}
              accessibilityState={{ checked: on, disabled: off }}
              disabled={off}
              onPress={() => onChange(PAID_BY.filter((x) => (x === p ? !on : value.includes(x))))}
              style={[styles.choice, on && styles.choiceOn]}
            >
              <Text style={[styles.text, on && styles.textOn]}>{`${on ? '✓ ' : ''}${paidByLabel(p)}`}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.note}>
        {value.includes('owed') ? 'Players can buy in on credit. What they owe comes off their cash-out.' : 'No credit: turn on Owes it to let players buy in now and pay later.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: {
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.md - 2,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  choiceOn: { borderColor: colors.accent },
  text: { color: colors.muted, fontSize: 15, fontWeight: '700' },
  textOn: { color: colors.accent },
  note: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
});
