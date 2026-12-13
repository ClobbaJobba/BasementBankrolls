import { useState } from 'react';
import { Alert, Linking } from 'react-native';

import { useAuth } from '../../lib/auth';
import { PRIVACY_POLICY_URL } from '../../lib/links';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { Body } from '../../ui/Title';
import { runDeleteAccountFlow } from './deleteAccountFlow';

const failureText = {
  apple_failed: "Apple couldn't confirm it's you. Try again.",
  failed: "Your account wasn't deleted. Check your connection and try again.",
} as const;

export function SettingsScreen() {
  const { profile, signOut } = useAuth();
  const [deleting, setDeleting] = useState(false);

  async function deleteMyAccount() {
    setDeleting(true);
    try {
      const result = await runDeleteAccountFlow(signOut);
      if (result === 'apple_failed' || result === 'failed') Alert.alert("Couldn't delete your account", failureText[result]);
      else if (result === 'not_confirmed') Alert.alert('Not deleted', 'Type DELETE exactly to confirm.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Screen scroll>
      <Body muted>{`Signed in as @${profile?.username ?? ''}`}</Body>
      <Button title="Sign out" variant="secondary" onPress={() => void signOut()} />
      <Button title="Privacy policy" variant="secondary" onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} />
      <SectionTitle>Danger zone</SectionTitle>
      <Button title="Delete account" variant="danger" onPress={deleteMyAccount} busy={deleting} />
    </Screen>
  );
}
