import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { useCallback, useState } from "react";
import { ActionSheetIOS, StyleSheet, Text, View } from "react-native";

import { getGroup, listGroupMembers, listJoinRequests } from "../../api/groups";
import { listPresets } from "../../api/presets";
import { listGroupSessions } from "../../api/sessions";
import { getGame, loggedGames } from "../../games/registry";
import { useAuth } from "../../lib/auth";
import { sessionTitle } from "../../lib/sessionTitle";
import {
  formatDuration,
  formatElapsed,
  formatSessionTimes,
} from "../../lib/time";
import { useAsync } from "../../lib/useAsync";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Card, Row, SectionTitle } from "../../ui/Card";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { ErrorView, Loading } from "../../ui/StateViews";
import { colors, space } from "../../ui/theme";
import { LeaderboardSection } from "../stats/LeaderboardSection";
import { groupTiers } from "../stats/tiers";

/** Recent sessions show this many at a time. */
export const SESSIONS_PAGE = 5;

/** What "Start a game" offers: a live session, then each game that's logged afterwards. */
export function startGameOptions(): {
  title: string;
  route: (groupId: string) => string;
}[] {
  return [
    {
      title: "Start a live session",
      route: (id) => `/group/${id}/new-session`,
    },
    ...loggedGames().map((g) => ({
      title: g.logEntry?.buttonTitle ?? `Log ${g.label}`,
      route: (id: string) => `/group/${id}/log/${g.key}`,
    })),
  ];
}

/**
 * A group's page: the cog (settings) in the header and, for owners and admins, the invite
 * icon under it; any live session; Start a game and View members; the leaderboard; and
 * recent sessions, five at a time.
 */
export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [sessionCount, setSessionCount] = useState(SESSIONS_PAGE);
  const state = useAsync(async () => {
    const [group, members, sessions, presets, requests] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
      listGroupSessions(id),
      listPresets(id),
      listJoinRequests(id),
    ]);
    return { group, members, sessions, presets, requests };
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  const { group, members, sessions, presets, requests } = state.data;
  const myRole = members.find((m) => m.userId === profile?.id)?.role;
  const canManage = myRole === "owner" || myRole === "admin";
  const liveSessions = sessions.filter((s) => s.status === "live");
  const pastSessions = sessions.filter((s) => s.status === "ended");
  const title = (s: (typeof sessions)[number]) =>
    sessionTitle(
      s,
      presets.find((p) => p.id === s.preset_id)?.name ?? group.name,
    );

  function startGame() {
    const options = startGameOptions();
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: "Start a game",
        options: [...options.map((o) => o.title), "Cancel"],
        cancelButtonIndex: options.length,
      },
      (i) => {
        if (i < options.length) router.push(options[i].route(group.id));
      },
    );
  }

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          title: group.name,
          headerShown: true,
          headerRight: () => (
            <IconButton
              symbol="gearshape"
              fallback="⚙︎"
              label="Group settings"
              onPress={() => router.push(`/group/${group.id}/settings`)}
            />
          ),
        }}
      />
      <View style={styles.about}>
        <Avatar
          name={group.name}
          path={group.avatar_url}
          bucket="group-pictures"
          size={56}
        />
        <Text style={[styles.description, !group.description && styles.muted]}>
          {group.description ??
            (canManage ? "Add a picture and description in settings." : "")}
        </Text>
        {canManage ? (
          <IconButton
            symbol="person.badge.plus"
            fallback="👤"
            label="Invite people and join requests"
            badge={requests.length}
            onPress={() => router.push(`/group/${group.id}/invite`)}
          />
        ) : null}
      </View>
      {liveSessions.map((s) => (
        <Card
          key={s.id}
          onPress={() => router.push(`/session/${s.id}`)}
          label="Open live session"
        >
          <View style={styles.live}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>LIVE</Text>
          </View>
          <Row
            left={title(s)}
            aside={sessionWhen(s)}
            sub={[
              s.hostName ? `Hosted by ${s.hostName}` : "Live now",
              gameLabel(s.game_kind),
            ].join("\n")}
            right={formatElapsed(new Date(s.started_at), new Date())}
          />
        </Card>
      ))}
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button title="Start a game" onPress={startGame} />
        </View>
        <View style={styles.flex}>
          <Button
            title="View members"
            variant="secondary"
            onPress={() => router.push(`/group/${group.id}/members`)}
          />
        </View>
      </View>
      <LeaderboardSection
        groupId={group.id}
        currency={group.currency}
        tiers={groupTiers(group.tiers)}
        version={pastSessions.length}
      />
      <SectionTitle>Recent sessions</SectionTitle>
      {pastSessions.length === 0 ? (
        <Text style={styles.muted}>No finished sessions yet.</Text>
      ) : null}
      {pastSessions.slice(0, sessionCount).map((s) => (
        <Card
          key={s.id}
          onPress={() => router.push(`/session/${s.id}`)}
          label="Open session"
        >
          <Row
            left={title(s)}
            aside={sessionWhen(s)}
            sub={pastSessionLine(s)}
          />
        </Card>
      ))}
      {pastSessions.length > sessionCount ? (
        <Button
          title="Load more"
          variant="secondary"
          onPress={() => setSessionCount((n) => n + SESSIONS_PAGE)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  about: { flexDirection: "row", alignItems: "center", gap: space.md },
  description: { flex: 1, color: colors.text, fontSize: 15 },
  actions: { flexDirection: "row", gap: space.sm },
  flex: { flex: 1 },
  live: { flexDirection: "row", alignItems: "center", gap: 4 },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.win,
  },
  liveText: {
    color: colors.win,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  muted: { color: colors.muted, fontSize: 15 },
});

/** When a session ran, shown beside its name: "Dec 13, 8:00 PM – 10:15 PM · 2h 15m", or "Started …" while live. */
export function sessionWhen(
  s: { started_at: string; ended_at: string | null },
  timeZone?: string,
): string {
  const times = formatSessionTimes(s.started_at, s.ended_at, timeZone);
  return s.ended_at
    ? `${times} · ${formatDuration(s.started_at, s.ended_at)}`
    : times;
}

/** The name of a session's game type, e.g. "Poker". */
export function gameLabel(kind: string): string {
  try {
    return getGame(kind).label;
  } catch {
    return kind;
  }
}

/** "Hosted by Alice" above the game type, for a finished session. */
export function pastSessionLine(s: {
  hostName: string | null;
  game_kind: string;
}): string {
  return [s.hostName ? `Hosted by ${s.hostName}` : null, gameLabel(s.game_kind)]
    .filter((l): l is string => l !== null)
    .join("\n");
}
