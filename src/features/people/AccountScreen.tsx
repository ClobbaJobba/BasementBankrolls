import { router, Stack, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { pickAvatar, removeAvatar, setAvatar } from '../../api/avatars';
import { claimUsername } from '../../api/profile';
import { toApiError } from '../../api/rpc';
import { OFFENSIVE_TEXT } from '../../lib/offensive';
import { BIO_MAX, listIncomingRequests, setBio } from '../../api/people';
import type { Profile } from '../../api/types';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { FormGroup } from '../../ui/FormGroup';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import { apiErrorText } from '../auth/messages';
import { incomingList } from './FriendRequestsScreen';

const openProfile = (id: string) => router.push(`/user/${id}`);

/**
 * Edit profile (route /account, opened from Edit profile on your own profile page, or your own
 * row on the Players tab): your picture (tap it to change), your display name and your bio (Save is in the header),
 * Ways to pay you, and Follow requests when any are waiting. Friends, following and followers are on the Players tab.
 */
export function AccountScreen() {
  const { profile, refreshProfile } = useAuth();
  const requests = useAsync(listIncomingRequests, []);
  const [uploading, setUploading] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void requests.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  function changePicture() {
    if (!profile) return;
    const has = !!profile.avatar_url;
    const options = ['Choose a photo', ...(has ? ['Remove photo'] : []), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Profile picture', options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: has ? 1 : undefined },
      async (i) => {
        try {
          if (i === 0) {
            const picked = await pickAvatar();
            if (!picked) return;
            setUploading(true);
            await setAvatar(profile.id, picked, profile.avatar_url);
          } else if (has && i === 1) {
            setUploading(true);
            await removeAvatar(profile.avatar_url);
          } else return;
          await refreshProfile();
        } catch {
          Alert.alert("Couldn't change your picture", 'Check your connection and try again.');
        } finally {
          setUploading(false);
        }
      },
    );
  }

  const incoming = incomingList(requests.data);

  return (
    <Screen scroll>
      {profile ? (
        <View style={styles.me}>
          <Pressable accessibilityRole="button" accessibilityLabel="Change profile picture" onPress={changePicture} disabled={uploading}>
            <Avatar name={profile.display_name} path={profile.avatar_url} size={64} />
            <Text style={styles.edit}>{uploading ? '…' : 'Edit'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => openProfile(profile.id)} style={styles.meText}>
            <Text style={styles.name} numberOfLines={1}>
              {profile.display_name}
            </Text>
            <Text style={styles.sub}>{`@${profile.username} · ${profile.visibility === 'public' ? 'Public' : 'Private'}`}</Text>
          </Pressable>
        </View>
      ) : null}
      {profile ? <ProfileForm key={profile.id} profile={profile} onSaved={refreshProfile} /> : null}

      <FormGroup>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ways to pay you"
          onPress={() => router.push('/ways-to-pay' as Href)}
          style={({ pressed }) => [styles.pay, pressed && styles.pressed]}
        >
          <View style={styles.meText}>
            <Text style={styles.payTitle}>Ways to pay you</Text>
            <Text style={styles.sub}>Your Venmo and Zelle, for friends and games</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      </FormGroup>

      {incoming.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Follow requests, ${incoming.length}`}
          onPress={() => router.push('/requests')}
          style={styles.requests}
        >
          <Text style={styles.requestsText}>{`Follow requests (${incoming.length})`}</Text>
          <Text style={styles.requestsText}>›</Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

/** Your display name and bio, saved together from the header. Your @username stays the same. */
function ProfileForm({ profile, onSaved }: { profile: Profile; onSaved(): Promise<unknown> }) {
  const [name, setName] = useState(profile.display_name);
  const [bio, setBioText] = useState(profile.bio ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameChanged = name.trim() !== profile.display_name;
  const bioChanged = bio.trim() !== (profile.bio ?? '').trim();

  async function save() {
    const next = name.trim();
    if (!next) {
      setError(apiErrorText('invalid_display_name'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (nameChanged) await claimUsername(profile.username, next);
    } catch (e) {
      setError(apiErrorText(toApiError(e).code));
      setBusy(false);
      return;
    }
    try {
      if (bioChanged) await setBio(bio);
      await onSaved();
      router.back();
    } catch (e) {
      Alert.alert("Couldn't save your profile", toApiError(e).code === 'offensive_words' ? OFFENSIVE_TEXT : 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Stack.Screen
        options={{ headerRight: () => <HeaderTextButton title="Save" bold busy={busy} disabled={!nameChanged && !bioChanged} onPress={() => void save()} /> }}
      />
      <TextField
        label="Display name"
        value={name}
        onChangeText={(t) => {
          setName(t);
          setError(null);
        }}
        maxLength={40}
        autoCorrect={false}
        returnKeyType="done"
        error={error}
        hint="How your name shows to everyone. Your @username stays the same."
      />
      <TextField
        label="Bio"
        placeholder="A line about you and your game. Anyone who can open your profile sees it."
        value={bio}
        onChangeText={setBioText}
        multiline
        maxLength={BIO_MAX}
      />
    </>
  );
}

const styles = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  edit: { color: colors.accent, fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 2 },
  meText: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 22, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 14 },
  pay: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 4 },
  payTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  chevron: { color: colors.muted, fontSize: 22 },
  pressed: { opacity: 0.6 },
  requests: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  requestsText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
