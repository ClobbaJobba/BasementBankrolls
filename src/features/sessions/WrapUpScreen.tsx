import { router, useLocalSearchParams } from 'expo-router';

import { setMyLog, setMyPostTitle } from '../../api/sessions';
import { useAuth } from '../../lib/auth';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { Body } from '../../ui/Title';
import { LogEditor } from './LogEditor';
import { SessionPhotos } from './SessionPhotos';
import { useLiveSession } from './useLiveSession';

/**
 * Opens right after you cash out: your headline, a caption for the night and
 * your photos, all optional. Each saves itself; Done just closes the screen.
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
      <Body muted>{"Add a headline, a caption and photos, all optional. The session gets one post on the feed, and these show next to your name on it."}</Body>
      {me ? (
        <>
          <LogEditor
            key={`title:${session.id}`}
            label="Your headline"
            placeholder={`e.g. "Rivered twice and still up"`}
            initial={me.post_title}
            onSave={(t) => setMyPostTitle(session.id, t)}
            maxLength={80}
            multiline={false}
          />
          <LogEditor
            key={`me:${session.id}`}
            label="Caption"
            placeholder="Your notes from the night. They go on the session's post next to your result."
            initial={me.log}
            onSave={(t) => setMyLog(session.id, t)}
          />
        </>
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
