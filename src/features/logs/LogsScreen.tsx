import { router } from 'expo-router';

import { useAuth } from '../../lib/auth';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { Title } from '../../ui/Title';
import { FeedList } from '../feed/FeedList';

/**
 * The Logs tab: every post of yours, newest first. Group sessions log themselves when they
 * end; New log adds a personal cash game you played outside the app's groups.
 */
export function LogsScreen() {
  const { profile } = useAuth();
  return (
    <Screen scroll>
      <Title>Logs</Title>
      <Button title="New log" onPress={() => router.push('/log/new')} />
      <SectionTitle>Your posts</SectionTitle>
      {profile ? (
        <FeedList
          view="people"
          userId={profile.id}
          emptyText="Your group sessions show up here when they end. Tap New log for games you played elsewhere."
        />
      ) : null}
    </Screen>
  );
}
