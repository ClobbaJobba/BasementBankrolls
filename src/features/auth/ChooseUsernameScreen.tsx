import { useState } from 'react';

import { claimUsername } from '../../api/profile';
import { toApiError } from '../../api/rpc';
import { useAuth } from '../../lib/auth';
import { validateUsername } from '../../lib/username';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { Body, Title } from '../../ui/Title';
import { apiErrorText, usernameErrorText } from './messages';

/** Shown once after the first sign-in (Apple or email): pick a unique username and a display name. */
export function ChooseUsernameScreen() {
  const { suggestedName, refreshProfile } = useAuth();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState(suggestedName ?? '');
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = validateUsername(username);
  const usernameError = username.length > 0 && !check.ok ? usernameErrorText[check.error] : serverError;

  async function submit() {
    setServerError(null);
    if (!check.ok) return;
    if (!displayName.trim()) {
      setServerError(apiErrorText('invalid_display_name'));
      return;
    }
    setBusy(true);
    try {
      await claimUsername(check.username, displayName.trim());
      // Saved, but if the profile can't be read back the app can't move on: say so
      // instead of leaving the button looking like it did nothing.
      if (!(await refreshProfile())) setServerError(apiErrorText('profile_load_failed'));
    } catch (e) {
      setServerError(apiErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll>
      <Title>Pick a username</Title>
      <Body muted>This is how friends find you. You can change it later.</Body>
      <TextField
        label="Username"
        value={username}
        onChangeText={(t) => {
          setUsername(t);
          setServerError(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username-new"
        placeholder="e.g. river_rat"
        error={usernameError}
        hint="3 to 20 characters: letters, numbers and _"
        maxLength={20}
      />
      <TextField
        label="Display name"
        value={displayName}
        onChangeText={setDisplayName}
        placeholder="Your name"
        maxLength={40}
        autoComplete="name"
      />
      <Button title="Continue" onPress={submit} busy={busy} disabled={!check.ok} />
    </Screen>
  );
}
