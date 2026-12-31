import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { toApiError } from '../../api/rpc';
import { OFFENSIVE_TEXT } from '../../lib/offensive';
import { TextField } from '../../ui/TextField';
import { colors } from '../../ui/theme';

/** How long after the last keystroke the log saves itself. */
export const AUTOSAVE_DELAY_MS = 1000;

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * A text box for a session log that saves itself: a moment after you stop typing, when
 * you leave the box, and when you leave the screen. Saving blank clears the log.
 */
export function LogEditor({
  label,
  placeholder,
  initial,
  onSave,
  maxLength = 2000,
  multiline = true,
  variant,
  onStateChange,
}: {
  label: string;
  placeholder: string;
  initial: string | null;
  onSave(text: string): Promise<unknown>;
  /** The most characters allowed (a log: 2,000). */
  maxLength?: number;
  /** False for a one-line box, like a post's title. */
  multiline?: boolean;
  /** How the box looks (TextField's variants), e.g. 'row' inside a FormGroup. */
  variant?: 'stacked' | 'row' | 'area';
  /**
   * For a screen that shows one "Saved" for several boxes: gets each change of state, and
   * then this box only shows its own line when saving fails.
   */
  onStateChange?(state: SaveState): void;
}) {
  const [text, setText] = useState(initial ?? '');
  const [state, setState] = useState<SaveState>('idle');
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const saved = useRef((initial ?? '').trim()); // what the server has
  const latest = useRef(text);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);
  const onStateRef = useRef(onStateChange);
  useEffect(() => {
    onStateRef.current = onStateChange;
  }, [onStateChange]);
  useEffect(() => {
    onStateRef.current?.(state);
  }, [state]);

  async function save() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const value = latest.current;
    if (value.trim() === saved.current) return;
    if (mounted.current) setState('saving');
    try {
      await onSaveRef.current(value);
      saved.current = value.trim();
      if (!mounted.current) return;
      // Only show "Saved" if nothing new was typed while saving.
      setState(latest.current.trim() === saved.current ? 'saved' : 'idle');
    } catch (e) {
      if (!mounted.current) return;
      setErrorCode(toApiError(e).code);
      setState('error');
    }
  }

  function change(next: string) {
    setText(next);
    latest.current = next;
    setState('idle');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
  }

  // Leaving the screen: save anything still waiting.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) void save();
    };
    // save only reads refs, so it's safe to use the first one.
  }, []);

  const status =
    state === 'saving'
      ? 'Saving…'
      : state === 'saved'
        ? 'Saved'
        : state === 'error'
          ? errorCode === 'text_too_long'
            ? `Couldn't save: keep it under ${maxLength.toLocaleString('en-US')} characters.`
            : errorCode === 'offensive_words'
              ? OFFENSIVE_TEXT
              : "Couldn't save. Check your connection; it tries again when you type or tap away."
          : null;

  return (
    <>
      <TextField
        label={label}
        placeholder={placeholder}
        value={text}
        onChangeText={change}
        onBlur={() => void save()}
        multiline={multiline}
        maxLength={maxLength}
        variant={variant}
      />
      {status && (!onStateChange || state === 'error') ? (
        <Text style={[styles.status, state === 'error' && styles.error]} accessibilityLiveRegion="polite">
          {status}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  status: { color: colors.muted, fontSize: 13 },
  error: { color: colors.danger },
});
