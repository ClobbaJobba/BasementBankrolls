import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { useCallback, useState } from "react";
import { ActionSheetIOS, StyleSheet, Text, View } from "react-native";

import { getGroup, listGroupMembers, listJoinRequests } from "../../api/groups";
import { listGroupSessions } from "../../api/sessions";
import { getMyResults } from "../../api/stats";
import { getGame, loggedGames } from "../../games/registry";
import { useAuth } from "../../lib/auth";
import { formatMoney } from "../../lib/money";
import { sessionTitle } from "../../lib/sessionTitle";
import {
  formatDuration,
  formatElapsed,
  formatSessionTimes,
} from "../../lib/time";
import { useAsync } from "../../lib/useAsync";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Card, Row } from "../../ui/Card";
import { EmptyState } from "../../ui/EmptyState";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { SegmentedTabs } from "../../ui/SegmentedTabs";
import { ErrorView, Loading } from "../../ui/StateViews";
import { colors, radius, space } from "../../ui/theme";
import { LeaderboardSection } from "../stats/LeaderboardSection";
import { groupTiers } from "../stats/tiers";

/** The tabs under a group's hero card. */
export const GROUP_TABS = ["leaderboard", "sessions"] as const;
export type GroupTab = (typeof GROUP_TABS)[number];
const groupTabName: Record<GroupTab, string> = { leaderboard: "Leaderboard", sessions: "Sessions" };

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
 * The hero card's main button: "Start a game" normally, but while the group has a live
 * session it's "Join live session" and opens that session (the newest, if there are more).
 */
export function primaryGameAction(liveSessionIds: string[]): {
  title: string;
  sessionId: string | null;
} {
  return liveSessionIds.length > 0
    ? { title: "Join live session", sessionId: liveSessionIds[0] }
    : { title: "Start a game", sessionId: null };
}

/**
 * A group's page: the cog (settings) in the header and, for owners and admins, the invite
 * icon under it; any live session; Start a game (or Join live session while one is running)
 * and View members; the leaderboard; and
 * recent sessions, five at a time.
 */
export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [sessionCount, setSessionCount] = useState(SESSIONS_PAGE);
  const [tab, setTab] = useState<GroupTab>("leaderboard");
  const state = useAsync(async () => {
    const [group, members, sessions, requests, mine] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
      listGroupSessions(id),
      listJoinRequests(id),
      // Your own results, for your sessions and net in this group (the hero card's rows).
      getMyResults().catch(() => null),
    ]);
    return { group, members, sessions, requests, mine };
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  const { group, members, sessions, requests } = state.data;
  const myRole = members.find((m) => m.userId === profile?.id)?.role;
  const canManage = myRole === "owner" || myRole === "admin";
  const liveSessions = sessions.filter((s) => s.status === "live");
  const pastSessions = sessions.filter((s) => s.status === "ended");
  const title = (s: (typeof sessions)[number]) =>
    sessionTitle(s, s.presetName ?? group.name);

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

  const primary = primaryGameAction(liveSessions.map((s) => s.id));
  function onPrimary() {
    if (primary.sessionId) router.push(`/session/${primary.sessionId}`);
    else startGame();
  }

  const mine = (state.data.mine ?? []).filter((r) => r.group_id === group.id);
  const myNet = mine.reduce((sum, r) => sum + r.result_cents, 0);
  const mySessions = new Set(mine.map((r) => r.session_id)).size;
  const last = pastSessions[0];
  const board: { label: string; value: string; color?: string }[] = [
    { label: "Your sessions", value: String(mySessions) },
    ...(mySessions > 0
      ? [{ label: "Your net", value: formatMoney(myNet, group.currency, { sign: true }), color: myNet > 0 ? colors.win : myNet < 0 ? colors.loss : undefined }]
      : []),
    {
      label: "Last game",
      value: last?.ended_at ? new Date(last.ended_at).toLocaleDateString([], { month: "short", day: "numeric" }) : "None yet",
    },
  ];

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          title: "",
          headerShown: true,
          headerRight: () => (
            <View style={styles.headerIcons}>
              {canManage ? (
                <IconButton
                  symbol="person.badge.plus"
                  fallback="👤"
                  label="Invite people and join requests"
                  badge={requests.length}
                  onPress={() => router.push(`/group/${group.id}/invite`)}
                />
              ) : null}
              <IconButton
                symbol="gearshape"
                fallback="⚙︎"
                label="Group settings"
                onPress={() => router.push(`/group/${group.id}/settings`)}
              />
            </View>
          ),
        }}
      />
      <View style={styles.hero}>
        <View style={styles.head}>
          <View style={styles.ring}>
            <Avatar name={group.name} path={group.avatar_url} bucket="group-pictures" size={56} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.name} accessibilityRole="header">
              {group.name}
            </Text>
            <Text style={styles.detail}>{`${members.length} ${members.length === 1 ? "person" : "people"} · ${group.currency}`}</Text>
          </View>
        </View>
        {group.description ? (
          <Text style={styles.description}>{group.description}</Text>
        ) : canManage ? (
          <Text style={styles.muted}>Add a picture and description in settings.</Text>
        ) : null}
        <View style={styles.board}>
          {board.map((r, i) => (
            <View key={r.label} style={[styles.boardRow, i > 0 && styles.divider]}>
              <Text style={styles.boardLabel}>{r.label}</Text>
              <Text style={[styles.boardValue, r.color ? { color: r.color } : null]}>{r.value}</Text>
            </View>
          ))}
        </View>
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button title={primary.title} onPress={onPrimary} />
          </View>
          <View style={styles.flex}>
            <Button title="Members" variant="secondary" onPress={() => router.push(`/group/${group.id}/members`)} />
          </View>
        </View>
      </View>
      {liveSessions.map((s) => (
        <Card key={s.id} onPress={() => router.push(`/session/${s.id}`)} label="Open live session">
          <View style={styles.live}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>LIVE</Text>
          </View>
          <Row
            left={title(s)}
            aside={sessionWhen(s)}
            sub={[s.hostName ? `Hosted by ${s.hostName}` : "Live now", gameLabel(s.game_kind)].join("\n")}
            right={formatElapsed(new Date(s.started_at), new Date())}
          />
        </Card>
      ))}
      <SegmentedTabs<GroupTab> label="Group sections" tabs={GROUP_TABS} value={tab} onChange={setTab} format={(t) => groupTabName[t]} />
      {tab === "leaderboard" ? (
        <LeaderboardSection groupId={group.id} currency={group.currency} tiers={groupTiers(group.tiers)} version={pastSessions.length} hideTitle />
      ) : (
        <>
          {pastSessions.length === 0 ? (
            <EmptyState
              emoji="🎲"
              title="No finished sessions yet"
              text="Sessions show up here when they end, and everyone's results count toward the leaderboard."
              action={{ title: primary.title, onPress: onPrimary }}
            />
          ) : null}
          {pastSessions.slice(0, sessionCount).map((s) => (
            <Card key={s.id} onPress={() => router.push(`/session/${s.id}`)} label="Open session">
              <Row left={title(s)} aside={sessionWhen(s)} sub={pastSessionLine(s)} />
            </Card>
          ))}
          {pastSessions.length > sessionCount ? (
            <Button title="Load more" variant="secondary" onPress={() => setSessionCount((n) => n + SESSIONS_PAGE)} />
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerIcons: { flexDirection: "row", alignItems: "center", gap: space.lg },
  hero: {
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  head: { flexDirection: "row", alignItems: "center", gap: space.md },
  ring: { borderWidth: 2, borderColor: colors.accent, borderRadius: 999, padding: 1 },
  name: { color: colors.text, fontSize: 20, fontWeight: "800" },
  detail: { color: colors.muted, fontSize: 14, marginTop: 2 },
  description: { color: colors.text, fontSize: 15, lineHeight: 21 },
  board: { borderRadius: radius.sm, backgroundColor: colors.background, paddingHorizontal: space.sm + 2, paddingVertical: space.xs },
  boardRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  boardLabel: { color: colors.text, fontSize: 15 },
  boardValue: { color: colors.text, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  actions: { flexDirection: "row", gap: space.sm, marginTop: space.xs },
  flex: { flex: 1 },
  live: { flexDirection: "row", alignItems: "center", gap: 4 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.win },
  liveText: { color: colors.win, fontSize: 12, fontWeight: "800", letterSpacing: 0.5 },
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
