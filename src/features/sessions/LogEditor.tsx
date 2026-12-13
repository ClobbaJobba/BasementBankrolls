import { useState } from 'react';
import { Alert } from 'react-native';

import { toApiError } from '../../api/rpc';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';

/** A text box for a session log with a Save button. Saving blank clears the log. */
export function LogEditor({
  label,
  placeholder,
  initial,
  onSave,
}: {
  label: string;
  placeholder: string;
  initial: string | null;
  onSave(text: string): Promise<void>;
}) {
  const [text, setText] = useState(initial ?? '');
  const [busy, setBusy] = useState(false);
  const changed = text.trim() !== (initial ?? '').trim();

  async function save() {
    setBusy(true);
    try {
      await onSave(text);
    } catch (e) {
      const code = toApiError(e).code;
      Alert.alert(
        "Couldn't save your log",
        code === 'log_closed'
          ? 'Logs close 48 hours after the session ends.'
          : code === 'text_too_long'
            ? 'Keep it under 2,000 characters.'
            : 'Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TextField label={label} placeholder={placeholder} value={text} onChangeText={setText} multiline maxLength={2000} />
      {changed ? <Button title="Save log" variant="secondary" onPress={save} busy={busy} /> : null}
    </>
  );
}
