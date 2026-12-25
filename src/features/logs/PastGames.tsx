import { getSessionPost } from '../../api/feed';
import { signPhotoUrls } from '../../api/photos';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { SkeletonPost } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { Body } from '../../ui/Title';
import { FeedPost } from '../feed/FeedPost';
import { GameRow, type GameRowText } from './GameRow';
import { MonthCard } from './MonthCard';
import { byMonth } from './months';

/** A finished session in a list that isn't made of posts (someone's history, a rivalry). */
export interface PastGame extends Omit<GameRowText, 'startedAt'> {
  sessionId: string;
  groupId: string;
  /** Null when only its end is known. */
  startedAt: string | null;
  endedAt: string;
}

/**
 * Finished sessions, newest first, as the same rows as You > Sessions: under a heading per month,
 * and each opens its post in place, loaded when you tap it. `playedBy` is for sessions that person
 * played wherever they were (see getSessionPost).
 */
export function PastGames({ games, playedBy }: { games: PastGame[]; playedBy?: string }) {
  return (
    <>
      {byMonth(games, (g) => ({ at: g.endedAt, cents: g.cents, currency: g.currency })).map((m) => (
        <MonthCard key={m.key} month={m}>
          {m.games.map((g, i) => (
            <GameRow key={g.sessionId} game={{ ...g, startedAt: g.startedAt ?? g.endedAt }} first={i === 0}>
              <SessionPost game={g} playedBy={playedBy} />
            </GameRow>
          ))}
        </MonthCard>
      ))}
    </>
  );
}

function SessionPost({ game, playedBy }: { game: PastGame; playedBy?: string }) {
  const { profile } = useAuth();
  const state = useAsync(async () => {
    const post = await getSessionPost({ ...game, playedBy });
    const urls = post ? await signPhotoUrls(post.players.flatMap((p) => p.photos.map((ph) => ph.path))) : {};
    return { post, urls };
  }, [game.sessionId]);
  if (!state.data) return state.error ? <ErrorView onRetry={state.reload} /> : <SkeletonPost />;
  const { post, urls } = state.data;
  if (!post) return <Body muted>{"This session's post isn't available."}</Body>;
  return <FeedPost post={post} urls={urls} myUserId={profile?.id ?? null} onChange={() => void state.reload()} />;
}
