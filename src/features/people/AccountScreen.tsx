import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { pickAvatar, removeAvatar, setAvatar } from '../../api/avatars';
import { claimUsername } from '../../api/profile';
import { toApiError } from '../../api/rpc';
import { BIO_MAX, listIncomingRequests, setBio } from '../../api/people';
import { getMyResults } from '../../api/stats';
import { useAuth } from '../../lib/auth';
import { formatMoney, moneyTone } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import { apiErrorText } from '../auth/messages';
import { LogEditor } from '../sessions/LogEditor';
import { summarize } from '../stats/statsSummary';
import { incomingList } from './FriendRequestsScreen';

const openProfile = (id: string) => router.push(`/user/${id}`);

/**
 * Edit profile (route /account, opened from Edit profile on your own profile page, or your own
 * row on the Players tab): your picture (tap it to change), your display name, your all-time
 * totals (what you've put in, and your net), your bio (saves as you type), and Friend requests
 * when any are waiting. Your friends and guests are on the Players tab.
 */
export function AccountScreen() {
  const { profile, refreshProfile } = useAuth();
  const requests = useAsync(listIncomingRequests, []);
  const results = useAsync(() => getMyResults(), []);
  const [uploading, setUploading] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void requests.reload();
      void results.reload();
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
  const totals = summarize(results.data ?? []);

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
      {profile ? (
        <DisplayNameEditor key={`name:${profile.id}`} username={profile.username} current={profile.display_name} onSaved={refreshProfile} />
      ) : null}
      <View style={styles.totals} accessibilityLabel="Your totals">
        <Text style={styles.totalsLabel}>Totals</Text>
        {totals.length === 0 ? <Text style={styles.sub}>Nothing logged yet.</Text> : null}
        {totals.map((t) => {
          const tone = moneyTone(t.netCents);
          return (
            <Text key={t.currency} style={styles.totalLine}>
              {`Total logged ${formatMoney(t.stakeCents, t.currency)} · Net `}
              <Text style={[styles.net, tone && { color: colors[tone] }]}>{formatMoney(t.netCents, t.currency, { sign: true })}</Text>
            </Text>
          );
        })}
      </View>
      {profile ? (
        <LogEditor
          key={`bio:${profile.id}`}
          label="Bio"
          placeholder="A line about you and your game. Anyone who can open your profile sees it."
          initial={profile.bio}
          maxLength={BIO_MAX}
          onSave={(t) => setBio(t).then(refreshProfile)}
        />
      ) : null}

      {incoming.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Friend requests, ${incoming.length}`}
          onPress={() => router.push('/requests')}
          style={styles.requests}
        >
          <Text style={styles.requestsText}>{`Friend requests (${incoming.length})`}</Text>
          <Text style={styles.requestsText}>›</Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

/** Your display name, with a Save button once you've changed it. Your @username stays the same. */
function DisplayNameEditor({ username, current, onSaved }: { username: string; current: string; onSaved(): Promise<unknown> }) {
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = name.trim() !== current;

  async function save() {
    const next = name.trim();
    if (!next) {
      setError(apiErrorText('invalid_display_name'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await claimUsername(username, next);
      setName(next);
      await onSaved();
    } catch (e) {
      setError(apiErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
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
        onSubmitEditing={() => changed && void save()}
        error={error}
        hint="How your name shows to everyone. Your @username stays the same."
      />
      {changed ? <Button title="Save name" onPress={() => void save()} busy={busy} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  edit: { color: colors.accent, fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 2 },
  meText: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 22, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 14 },
  totals: {
    gap: 4,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  totalsLabel: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  totalLine: { color: colors.text, fontSize: 16 },
  net: { fontWeight: '700' },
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
