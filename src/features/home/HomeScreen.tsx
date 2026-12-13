import { useAuth } from '../../lib/auth';
import { Screen } from '../../ui/Screen';
import { Body, Title } from '../../ui/Title';

export function HomeScreen() {
  const { profile } = useAuth();
  return (
    <Screen scroll>
      <Title>{`Hi, ${profile?.display_name ?? 'there'}`}</Title>
      <Body muted>{`@${profile?.username ?? ''}`}</Body>
    </Screen>
  );
}
