import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { pickAvatar, setAvatar } from '../../api/avatars';
import { claimUsername } from '../../api/profile';
import { toApiError } from '../../api/rpc';
import { useAuth } from '../../lib/auth';
import { validateUsername } from '../../lib/username';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { FormGroup } from '../../ui/FormGroup';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import { apiErrorText, usernameErrorText } from './messages';

type Photo = NonNullable<Awaited<ReturnType<typeof pickAvatar>>>;

/**
 * Shown once after the first sign-in (Apple or email): a live preview of your profile card with a
 * tap-to-add picture, then your username and display name in one group, and Continue at the bottom.
 */
export function ChooseUsernameScreen() {
  const { session, suggestedName, refreshProfile } = useAuth();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState(suggestedName ?? '');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = validateUsername(username);
  const usernameError = username.length > 0 && !check.ok ? usernameErrorText[check.error] : serverError;
  const shownName = displayName.trim() || 'Your name';
  const handle = check.ok ? check.username : username.trim().toLowerCase();

  async function choosePhoto() {
    const picked = await pickAvatar().catch(() => null);
    if (picked) setPhoto(picked);
  }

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
      // The picture is a nice-to-have: if it fails to upload, you can add it later from Edit profile.
      if (photo && session) await setAvatar(session.user.id, photo, null).catch(() => undefined);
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
    <Screen scroll footer={<Button title="Continue" onPress={submit} busy={busy} disabled={!check.ok} />}>
      <Text style={styles.title} accessibilityRole="header">
        Pick a username
      </Text>
      <View style={styles.card}>
        <Pressable accessibilityRole="button" accessibilityLabel={photo ? 'Change picture' : 'Add a picture'} onPress={() => void choosePhoto()} hitSlop={6}>
          <View style={styles.ring}>
            {photo ? <Image source={{ uri: photo.uri }} style={styles.photo} /> : <Avatar name={shownName} path={null} size={84} />}
          </View>
          <View style={styles.cam}>
            <Text style={styles.camText}>📷</Text>
          </View>
        </Pressable>
        <Text style={styles.name} numberOfLines={1}>
          {shownName}
        </Text>
        {handle ? <Text style={styles.handle}>{`@${handle}`}</Text> : null}
      </View>
      <View>
        <FormGroup>
          <View style={styles.usernameRow}>
            <View style={styles.flex}>
              <TextField
                label="Username"
                variant="row"
                value={username}
                onChangeText={(t) => {
                  setUsername(t);
                  setServerError(null);
                }}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username-new"
                placeholder="river_rat"
                maxLength={20}
              />
            </View>
            {check.ok && !serverError ? (
              <Text style={styles.ok} accessibilityLabel="Username looks good">
                ✓
              </Text>
            ) : null}
          </View>
          <TextField label="Display name" variant="row" value={displayName} onChangeText={setDisplayName} placeholder="Your name" maxLength={40} autoComplete="name" />
        </FormGroup>
        {usernameError ? <Text style={styles.error}>{usernameError}</Text> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 16, fontWeight: '700', textAlign: 'center', paddingVertical: space.sm },
  card: {
    alignItems: 'center',
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ring: { borderWidth: 2, borderColor: colors.accent, borderRadius: 999, padding: 1 },
  photo: { width: 84, height: 84, borderRadius: 42 },
  cam: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  camText: { fontSize: 13 },
  name: { color: colors.text, fontSize: 22, fontWeight: '800' },
  handle: { color: colors.muted, fontSize: 15 },
  usernameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  ok: { color: colors.win, fontSize: 17, fontWeight: '800' },
  error: { color: colors.loss, fontSize: 14, paddingHorizontal: space.sm, paddingTop: space.sm },
});
