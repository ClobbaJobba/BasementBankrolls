import { useState } from 'react';
import { Alert, Linking } from 'react-native';

import { setProfileVisibility } from '../../api/people';
import { useAuth } from '../../lib/auth';
import { GAMBLING_HELP_URL } from '../../lib/links';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { Body } from '../../ui/Title';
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
      <SectionTitle>Support</SectionTitle>
      <Body muted>If poker stops being fun for you or someone you know, free and confidential help is available in the US by phone, text or chat.</Body>
      <Button title="Problem gambling help" variant="secondary" onPress={() => void Linking.openURL(GAMBLING_HELP_URL)} />
      <SectionTitle>Danger zone</SectionTitle>
      <Button title="Delete account" variant="danger" onPress={deleteMyAccount} busy={deleting} />
    </Screen>
  );
}
