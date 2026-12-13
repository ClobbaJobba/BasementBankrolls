import { useAuth } from '../../lib/auth';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { Body } from '../../ui/Title';

export function SettingsScreen() {
  const { profile, signOut } = useAuth();
  return (
    <Screen scroll>
      <Body muted>{`Signed in as @${profile?.username ?? ''}`}</Body>
      <Button title="Sign out" variant="secondary" onPress={() => void signOut()} />
    </Screen>
  );
}
