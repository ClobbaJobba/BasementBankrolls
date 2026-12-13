import { useId } from 'react';
import {
  InputAccessoryView,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { colors, radius, space } from './theme';

interface Props extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string | null;
  hint?: string;
}

/** iPhone number pads have no return key, so these keyboards get a "Done" bar on top. */
const NO_RETURN_KEY = new Set(['number-pad', 'decimal-pad', 'numeric', 'phone-pad']);

/**
 * True when the keyboard for these props needs a "Done" bar to close it: number pads,
 * and multi-line boxes (where return adds a line instead of closing the keyboard).
 */
export function needsDoneBar(props: Pick<TextInputProps, 'keyboardType' | 'multiline'>): boolean {
  return !!props.multiline || NO_RETURN_KEY.has(props.keyboardType ?? 'default');
}

/** A labelled text box with an optional error or hint underneath. */
export function TextField({ label, error, hint, ...input }: Props) {
  const accessoryId = `done-${useId()}`;
  const withDoneBar = Platform.OS === 'ios' && needsDoneBar(input);
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={[styles.input, input.multiline ? styles.multiline : null, error ? styles.inputError : null]}
        inputAccessoryViewID={withDoneBar ? accessoryId : undefined}
        {...input}
      />
      {withDoneBar ? (
        <InputAccessoryView nativeID={accessoryId}>
          <View style={styles.doneBar}>
            <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={Keyboard.dismiss} hitSlop={12}>
              <Text style={styles.done}>Done</Text>
            </Pressable>
          </View>
        </InputAccessoryView>
      ) : null}
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  label: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: space.md,
    color: colors.text,
    fontSize: 17,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: 14 },
  hint: { color: colors.muted, fontSize: 13 },
  doneBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  done: { color: colors.accent, fontSize: 17, fontWeight: '700' },
});
