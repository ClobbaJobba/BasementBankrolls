import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, StyleSheet, Switch, Text, View } from 'react-native';

import { setProfileVisibility, setSuggestMe } from '../../api/people';
import { useAuth } from '../../lib/auth';
import { GAMBLING_HELP_URL, SUPPORT_EMAIL } from '../../lib/links';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { SettingRows } from '../../ui/SettingRows';
import { colors, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { NotificationSettings } from './NotificationSettings';
import { runDeleteAccountFlow, usesApple } from './deleteAccountFlow';

type Visibility = 'private' | 'public';
const VISIBILITY: readonly Visibility[] = ['private', 'public'];

const failureText = {
  apple_failed: "Apple couldn't confirm it's you. Try again.",
  failed: "Your account wasn't deleted. Check your connection and try again.",
} as const;

export function SettingsScreen() {
  const { profile, session, signOut, refreshProfile } = useAuth();
  const [deleting, setDeleting] = useState(false);

  async function changeVisibility(v: Visibility) {
    try {
      await setProfileVisibility(v);
      await refreshProfile();
    } catch {
      Alert.alert("Couldn't change that", 'Check your connection and try again.');
    }
  }

  async function changeSuggestMe(on: boolean) {
    try {
      await setSuggestMe(on);
      await refreshProfile();
    } catch {
      Alert.alert("Couldn't change that", 'Check your connection and try again.');
    }
  }

  async function deleteMyAccount() {
    setDeleting(true);
    try {
      const result = await runDeleteAccountFlow(signOut, usesApple(session?.user));
      if (result === 'apple_failed' || result === 'failed') Alert.alert("Couldn't delete your account", failureText[result]);
      else if (result === 'not_confirmed') Alert.alert('Not deleted', 'Type DELETE exactly to confirm.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Screen scroll>
      <Body muted>{`Signed in as @${profile?.username ?? ''}`}</Body>
      <Chips
        label="Profile"
        options={VISIBILITY}
        value={(profile?.visibility ?? 'private') as Visibility}
        format={(v) => (v === 'public' ? 'Public' : 'Private')}
        onChange={(v) => {
          if (v === 'public') {
            Alert.alert(
              'Make your profile public?',
              "Anyone can follow you without asking and see your overall up/down and every session you've played. Other players show as Unknown unless they're in that group or friends with the viewer.",
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Make public', onPress: () => void changeVisibility('public') },
              ],
            );
          } else void changeVisibility('private');
        }}
      />
      <Body muted>
        {profile?.visibility === 'public'
          ? 'Anyone can follow you and see your results. Hide a session from its session page.'
          : 'Only friends and followers you approve can see your results.'}
      </Body>
      <View style={styles.line}>
        <Text style={styles.label}>Suggest me to people I may know</Text>
        <Switch
          value={profile?.suggest_me ?? true}
          onValueChange={(on) => void changeSuggestMe(on)}
          accessibilityLabel="Suggest me to people I may know"
        />
      </View>
      <SettingRows rows={[{ label: 'Blocked people', onPress: () => router.push('/blocked') }]} />
      <NotificationSettings />
      <SectionTitle>Support</SectionTitle>
      {SUPPORT_EMAIL ? <Button title="Email us" variant="secondary" onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} /> : null}
      <Body muted>If poker stops being fun for you or someone you know, free and confidential help is available in the US by phone, text or chat.</Body>
      <Button title="Problem gambling help" variant="secondary" onPress={() => void Linking.openURL(GAMBLING_HELP_URL)} />
      <SectionTitle>Danger zone</SectionTitle>
      <Button title="Delete account" variant="danger" onPress={deleteMyAccount} busy={deleting} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  label: { color: colors.text, fontSize: 16, flexShrink: 1 },
});
