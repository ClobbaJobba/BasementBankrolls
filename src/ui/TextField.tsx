import { useId, useRef, useState, type ComponentRef } from 'react';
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
  /**
   * 'stacked' (default): the label above a full-width box. 'row': the label on the left and
   * the text on the right, for a row inside a FormGroup. 'box': a small label inside its
   * own card with big text, for two side by side (like the blinds). 'inline': just a small
   * box, for a field inside a row; the label is only read out by screen readers. 'area':
   * the label above longer text with no box of its own, for a caption inside a FormGroup.
   */
  variant?: 'stacked' | 'row' | 'box' | 'inline' | 'area';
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

/**
 * A labelled text box with an optional error or hint underneath.
 *
 * The box keeps its own text while you type instead of being re-set from `value` on every
 * keystroke. With a controlled box the phone and the JavaScript can race: type "10" quickly
 * and the box can be set back to "1" after the "0" arrives, so the digit is lost. The
 * `value` prop is still the source of truth: when the screen changes it to something you
 * didn't type (clearing it after a send, say), the box is updated to match.
 */
export function TextField({ label, error, hint, value, onChangeText, variant = 'stacked', ...input }: Props) {
  const accessoryId = `done-${useId()}`;
  // What the box shows: set when the box is created, then kept by the box itself.
  const [typed, setTyped] = useState(value);
  const [shown, setShown] = useState({ text: value, version: 0 });
  if (value !== undefined && value !== typed) {
    // The screen changed the value itself: rebuild the box showing the new text.
    setTyped(value);
    setShown({ text: value, version: shown.version + 1 });
  }
  const box = useRef<ComponentRef<typeof TextInput>>(null);
  const withDoneBar = Platform.OS === 'ios' && needsDoneBar(input);
  const v = VARIANTS[variant];
  return (
    // In a row the text is a small target at the right, so a tap anywhere on the row counts.
    // Screen readers still go straight to the box.
    <Pressable accessible={false} disabled={variant !== 'row'} onPress={() => box.current?.focus()} style={[styles.wrap, v.wrap, variant === 'box' && error ? styles.inputError : null]}>
      <View style={v.line}>
        {variant === 'inline' ? null : <Text style={v.label}>{label}</Text>}
        <TextInput
          key={shown.version}
          ref={box}
          defaultValue={shown.text}
          onChangeText={(text) => {
            setTyped(text);
            onChangeText?.(text);
          }}
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          style={[v.input, input.multiline ? styles.multiline : null, (variant === 'stacked' || variant === 'inline') && error ? styles.inputError : null]}
          // A multi-line box grows with its text, so it never needs to scroll by itself. Left on,
          // a swipe that starts inside it stays in the box, and the screen can't close the keyboard.
          scrollEnabled={!input.multiline}
          inputAccessoryViewID={withDoneBar ? accessoryId : undefined}
          {...input}
        />
      </View>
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
    </Pressable>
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
  stackedLine: { gap: space.xs },
  rowWrap: { paddingVertical: space.sm + 4 },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowLabel: { color: colors.text, fontSize: 16 },
  rowInput: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'right',
    padding: 0,
  },
  boxWrap: {
    flex: 1,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.sm + 4,
    paddingVertical: space.sm,
  },
  boxLine: { gap: 2 },
  areaLine: { gap: 6 },
  areaInput: { color: colors.text, fontSize: 15, lineHeight: 21, padding: 0 },
  inlineWrap: { flex: 1 },
  inlineInput: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 7,
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  boxLabel: {
    color: colors.muted,
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  boxInput: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    padding: 0,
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

const VARIANTS = {
  stacked: { wrap: null, line: styles.stackedLine, label: styles.label, input: styles.input },
  row: { wrap: styles.rowWrap, line: styles.rowLine, label: styles.rowLabel, input: styles.rowInput },
  box: { wrap: styles.boxWrap, line: styles.boxLine, label: styles.boxLabel, input: styles.boxInput },
  inline: { wrap: styles.inlineWrap, line: null, label: null, input: styles.inlineInput },
  area: { wrap: styles.rowWrap, line: styles.areaLine, label: styles.rowLabel, input: styles.areaInput },
};
