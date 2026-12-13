import { router, useLocalSearchParams } from 'expo-router';

import { setMyLog } from '../../api/sessions';
import { useAuth } from '../../lib/auth';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { Body } from '../../ui/Title';
import { LogEditor } from './LogEditor';
import { SessionPhotos } from './SessionPhotos';
import { useLiveSession } from './useLiveSession';

/**
 * Opens right after you cash out (or leave a flips session): your note for the night and
 * your photos, both optional. The note saves itself; Done just closes the screen.
 */
export function WrapUpScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const live = useLiveSession(id);

  if (!live.data) return live.error ? <ErrorView onRetry={live.refresh} /> : <Loading />;
  const { session, players } = live.data;
  const me = players.find((p) => p.user_id === profile?.id) ?? null;

  return (
    <Screen scroll>
      <Body muted>Add a note and photos for your post. Both are optional, and you can change them later.</Body>
      {me ? (
        <LogEditor
          key={`me:${session.id}`}
          label="Your log"
          placeholder="Your notes from the night. They go on the feed with your result."
          initial={me.log}
          onSave={(t) => setMyLog(session.id, t)}
        />
      ) : null}
      <SessionPhotos
        sessionId={session.id}
        players={players}
        myUserId={profile?.id ?? null}
        isHost={session.owner_id === profile?.id}
        canAdd={!!me}
      />
      <Button title="Done" onPress={() => router.back()} />
    </Screen>
  );
}
