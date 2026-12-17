import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { pickAvatar, removeAvatar, setAvatar } from '../../api/avatars';
import { BIO_MAX, listFriends, listIncomingRequests, setBio } from '../../api/people';
import { getMyResults } from '../../api/stats';
import { useAuth } from '../../lib/auth';
import { formatMoney, moneyTone } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { SectionTitle } from '../../ui/Card';
import { IconButton } from '../../ui/IconButton';
import { PersonRow } from '../../ui/PersonRow';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { LogEditor } from '../sessions/LogEditor';
import { summarize } from '../stats/statsSummary';
import { incomingList } from './FriendRequestsScreen';

const openProfile = (id: string) => router.push(`/user/${id}`);

/** Whether a friend matches what's typed in the search box (name or username). */
export function friendMatches(p: { displayName: string; username: string }, query: string): boolean {
  const q = query.trim().toLowerCase().replace(/^@/, '');
  return !q || p.displayName.toLowerCase().includes(q) || p.username.toLowerCase().includes(q);
}

/**
 * The Account tab: your picture, name and all-time totals (what you've put in, and your net),
 * with Settings on the gear; your bio (saves as you type); then your friends, with a small Add button beside the heading and
 * a search box and Friend requests on top.
 */
export function PeopleScreen() {
  const { profile, refreshProfile } = useAuth();
  const requests = useAsync(listIncomingRequests, []);
  const friends = useAsync(listFriends, []);
  const results = useAsync(() => getMyResults(), []);
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void requests.reload();
      void friends.reload();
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
  const shownFriends = (friends.data ?? []).filter((p) => friendMatches(p, query));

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
          <IconButton symbol="gearshape" fallback="⚙︎" label="Settings" onPress={() => router.push('/settings')} />
        </View>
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

      <View style={styles.friendsHeader}>
        <SectionTitle>{`Friends (${friends.data?.length ?? 0})`}</SectionTitle>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add friends"
          onPress={() => router.push('/find-people')}
          hitSlop={10}
          style={({ pressed }) => [styles.addFriends, pressed && styles.pressed]}
        >
          <Text style={styles.addFriendsText}>+ Add</Text>
        </Pressable>
      </View>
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
      <TextField label="Search friends" placeholder="Name or @username" value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} />
      {friends.data && friends.data.length === 0 ? <Body muted>No friends yet.</Body> : null}
      {friends.data && friends.data.length > 0 && shownFriends.length === 0 ? <Body muted>No friends match.</Body> : null}
      {shownFriends.map((p) => (
        <PersonRow key={p.id} name={p.displayName} username={p.username} avatarPath={p.avatarPath} label={`Open ${p.displayName}`} onPress={() => openProfile(p.id)} />
      ))}
    </Screen>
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
  friendsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  addFriends: {
    paddingVertical: 3,
    paddingHorizontal: space.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  addFriendsText: { color: colors.accent, fontSize: 13, fontWeight: '700' },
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
