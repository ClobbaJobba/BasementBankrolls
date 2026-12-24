import { router, Stack, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { ActionSheetIOS, Pressable, StyleSheet, Text, View } from "react-native";

import { listGuestClaims } from "../../api/claims";
import { listDebts } from "../../api/debts";
import { getGroupPage, listSeasons, type GroupPage } from "../../api/groupPage";
import { getGroup, listGroupMembers, listJoinRequests } from "../../api/groups";
import { listMyGuests } from "../../api/guests";
import { listGameNights } from "../../api/nights";
import { listGroupSessions } from "../../api/sessions";
import { toApiError } from "../../api/rpc";
import { getMyResults } from "../../api/stats";
import { getGame } from "../../games/registry";
import { useAuth } from "../../lib/auth";
import { formatMoney } from "../../lib/money";
import { sessionTitle } from "../../lib/sessionTitle";
import { formatDuration, formatElapsed, formatSessionTimes } from "../../lib/time";
import { useAsync } from "../../lib/useAsync";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { Card, Row, SectionTitle } from "../../ui/Card";
import { EmptyState } from "../../ui/EmptyState";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { SegmentedTabs } from "../../ui/SegmentedTabs";
import { ErrorView, Loading } from "../../ui/StateViews";
import { colors, radius, space } from "../../ui/theme";
import { Body } from "../../ui/Title";
import { LeaderboardSection } from "../stats/LeaderboardSection";
import { groupTiers } from "../stats/tiers";
import { ClaimGuest } from "./ClaimGuest";
import { NightCard } from "../nights/NightCard";
import { nightDay, seatsText } from "../nights/nightText";
import { GroupHead, HeroCard } from "./GroupHead";
import { GroupRules } from "./GroupRules";
import { Highlights } from "./Highlights";
import { ManageButton } from "./ManageButton";
import { PublicGroupScreen } from "./PublicGroupScreen";
import { PublicNotice } from "./PublicNotice";
import { currentSeason } from "./seasons";

/** The tabs under a group's hero card, for its members. */
export const GROUP_TABS = ["highlights", "leaderboard", "nights", "rules"] as const;
export type GroupTab = (typeof GROUP_TABS)[number];
const groupTabName: Record<GroupTab, string> = { highlights: "Highlights", leaderboard: "Leaderboard", nights: "Nights", rules: "Rules" };

/** Recent sessions show this many at a time. */
export const SESSIONS_PAGE = 5;

/**
 * The hero card's main button: "Start a game" normally, but while the group has a live
 * session it's "Join live session" and opens that session (the newest, if there are more).
 */
export function primaryGameAction(liveSessionIds: string[]): {
  title: string;
  sessionId: string | null;
} {
  return liveSessionIds.length > 0 ? { title: "Join live session", sessionId: liveSessionIds[0] } : { title: "Start a game", sessionId: null };
}

/** A group's page (route /group/<id>): the members' one, or its public page for anyone else. */
export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const page = useAsync(() => getGroupPage(id), [id]);
  useFocusEffect(
    useCallback(() => {
      void page.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  if (page.error && toApiError(page.error).code === "not_found") {
    return (
      <Screen>
        <Stack.Screen options={{ title: "", headerShown: true }} />
        <Body muted>This group is only open to its members.</Body>
      </Screen>
    );
  }
  if (!page.data) return page.error ? <ErrorView onRetry={page.reload} /> : <Loading />;
  return page.data.isMember ? <MemberGroupScreen page={page.data} onPageChange={page.reload} /> : <PublicGroupScreen page={page.data} onChange={page.reload} />;
}

/**
 * The page for people in the group: the hero card with the next night, anything owed, Start a
 * game (or Join live session while one is running) and Members; any live session; then four
 * tabs: highlights, the leaderboard, nights (five at a time) and the group's rules. Owners and
 * admins also get Manage in the header (with a count of join requests); members get a ••• menu
 * instead, with the presets and the settings they can look at.
 */
function MemberGroupScreen({ page, onPageChange }: { page: GroupPage; onPageChange(): Promise<void> }) {
  const id = page.id;
  const { profile } = useAuth();
  const [sessionCount, setSessionCount] = useState(SESSIONS_PAGE);
  const [tab, setTab] = useState<GroupTab>("highlights");
  const state = useAsync(async () => {
    const [group, members, sessions, requests, mine, guests, claims, debts, nights, seasons] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
      listGroupSessions(id),
      listJoinRequests(id),
      // Your own results, for your sessions and net in this group (the hero card's rows).
      getMyResults().catch(() => null),
      // Extras: the page works without them.
      listMyGuests().catch(() => []),
      listGuestClaims(id).catch(() => []),
      listDebts(id).catch(() => []),
      listGameNights(id).catch(() => []),
      listSeasons(id).catch(() => []),
    ]);
    return { group, members, sessions, requests, mine, guests: guests.filter((g) => g.groupId === id && g.sessionsPlayed > 0), claims, debts, nights, seasons };
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  const { group, members, sessions, requests, guests, claims, debts, seasons } = state.data;
  const myRole = members.find((m) => m.userId === profile?.id)?.role;
  const canManage = myRole === "owner" || myRole === "admin";
  const liveSessions = sessions.filter((s) => s.status === "live");
  const pastSessions = sessions.filter((s) => s.status === "ended");
  const title = (s: (typeof sessions)[number]) => sessionTitle(s, s.presetName ?? group.name);

  function startGame() {
    router.push(`/group/${group.id}/start`);
  }

  function showMenu() {
    ActionSheetIOS.showActionSheetWithOptions({ options: ["Presets and chips", "Group settings", "Debts and credit", "Privacy", "Cancel"], cancelButtonIndex: 4 }, (i) => {
      if (i === 0) router.push(`/group/${group.id}/presets`);
      if (i === 1) router.push(`/group/${group.id}/settings`);
      if (i === 2) router.push(`/group/${group.id}/debts` as Href);
      if (i === 3) router.push(`/group/${group.id}/privacy` as Href);
    });
  }

  const primary = primaryGameAction(liveSessions.map((s) => s.id));
  function onPrimary() {
    if (primary.sessionId) router.push(`/session/${primary.sessionId}`);
    else startGame();
  }

  const mine = (state.data.mine ?? []).filter((r) => r.group_id === group.id);
  const mySessions = new Set(mine.map((r) => r.session_id)).size;
  const myClaim = claims.find((c) => c.userId === profile?.id) ?? null;
  // Owners and admins merge a guest themselves, from the guest's page.
  const canClaim = !!myRole && !canManage && (!!myClaim || (state.data.mine !== null && mySessions === 0 && guests.length > 0));
  const nights = state.data.nights;
  const next = nights[0];
  const owed = (list: typeof debts) => list.reduce((sum, d) => sum + d.leftCents, 0);
  const iOwe = owed(debts.filter((d) => d.mine));
  const owedToMe = owed(debts.filter((d) => d.creditorUser === profile?.id));
  const openDebts = () => router.push(`/group/${group.id}/debts` as Href);
  const board: { label: string; value: string; color?: string; hint?: string; onPress?: () => void }[] = [
    ...(next ? [{ label: "Next night", value: `${nightDay(next.startsAt, new Date())} · ${seatsText(next)}`, color: colors.accent }] : []),
    ...(iOwe > 0 ? [{ label: "You owe", value: `${formatMoney(iOwe, group.currency)} ›`, color: colors.accent, hint: "What you owe here", onPress: openDebts }] : []),
    ...(owedToMe > 0 ? [{ label: "You're owed", value: `${formatMoney(owedToMe, group.currency)} ›`, hint: "What you're owed here", onPress: openDebts }] : []),
  ];

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          title: "",
          headerShown: true,
          headerRight: () =>
            canManage ? (
              <ManageButton waiting={requests.length + claims.length} onPress={() => router.push(`/group/${group.id}/manage`)} />
            ) : (
              <IconButton symbol="ellipsis" fallback="•••" label="Group options" onPress={showMenu} size={20} />
            ),
        }}
      />
      {page.tellPublic ? <PublicNotice groupId={group.id} name={group.name} onDone={onPageChange} /> : null}
      <HeroCard>
        <GroupHead
          name={group.name}
          avatar={group.avatar_url}
          badge={canManage ? <Badge title={myRole === "owner" ? "Owner" : "Admin"} /> : null}
          detail={[
            page.visibility === "public" ? "Public group" : page.visibility === "discreet" ? "🔒 Discreet group" : "🔒 Private group",
            `${members.length} ${members.length === 1 ? "player" : "players"}`,
            ...(page.visibility === "public" ? [`${page.followers} ${page.followers === 1 ? "follower" : "followers"}`] : []),
          ].join(" · ")}
        />
        {group.description ? <Text style={styles.description}>{group.description}</Text> : canManage ? <Text style={styles.muted}>Add a picture, description and house rules from Manage.</Text> : null}
        {board.length > 0 ? (
          <View style={styles.board}>
            {board.map((r, i) => (
              <Pressable
                key={r.label}
                accessibilityRole={r.onPress ? "button" : undefined}
                accessibilityLabel={r.onPress ? r.hint : undefined}
                disabled={!r.onPress}
                onPress={r.onPress}
                style={[styles.boardRow, i > 0 && styles.divider]}
              >
                <Text style={styles.boardLabel}>{r.label}</Text>
                <Text style={[styles.boardValue, r.color ? { color: r.color } : null]}>{r.value}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button title={primary.title} onPress={onPrimary} />
          </View>
          <View style={styles.flex}>
            <Button title="Members" variant="secondary" onPress={() => router.push(`/group/${group.id}/members`)} />
          </View>
        </View>
      </HeroCard>
      {canClaim && profile ? <ClaimGuest groupId={group.id} myId={profile.id} guests={guests} claim={myClaim} onChange={state.reload} /> : null}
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
      <SegmentedTabs<GroupTab> byText label="Group sections" tabs={GROUP_TABS} value={tab} onChange={setTab} format={(t) => groupTabName[t]} />
      {tab === "highlights" ? (
        <Highlights
          groupId={group.id}
          currency={group.currency}
          season={currentSeason(seasons, new Date())}
          myId={profile?.id}
          version={pastSessions.length}
          onLeaderboard={() => setTab("leaderboard")}
          onNights={() => setTab("nights")}
          onMyHistory={() => router.push(`/group/${group.id}/history?user=${profile?.id}`)}
        />
      ) : tab === "leaderboard" ? (
        <LeaderboardSection groupId={group.id} currency={group.currency} seasons={seasons} myId={profile?.id} tiers={groupTiers(group.tiers)} version={pastSessions.length} />
      ) : tab === "rules" ? (
        group.house_rules || group.bank_difference_note ? (
          <HeroCard>
            <GroupRules houseRules={group.house_rules} bankDifferenceNote={group.bank_difference_note} />
          </HeroCard>
        ) : (
          <EmptyState
            emoji="📜"
            title="No house rules yet"
            text={canManage ? "Write down how your game runs, so everyone knows before they sit down." : "The owner or an admin can write down how this game runs."}
            action={canManage ? { title: "Add house rules", onPress: () => router.push(`/group/${group.id}/settings`) } : undefined}
          />
        )
      ) : (
        <>
          {nights.length > 0 ? <SectionTitle>Coming up</SectionTitle> : null}
          {nights.map((n) => (
            <NightCard key={n.id} night={n} myId={profile?.id} showGroup={false} />
          ))}
          {nights.length > 0 && pastSessions.length > 0 ? <SectionTitle>Played</SectionTitle> : null}
          {pastSessions.length === 0 && nights.length === 0 ? (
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
          {pastSessions.length > sessionCount ? <Button title="Load more" variant="secondary" onPress={() => setSessionCount((n) => n + SESSIONS_PAGE)} /> : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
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
export function sessionWhen(s: { started_at: string; ended_at: string | null }, timeZone?: string): string {
  const times = formatSessionTimes(s.started_at, s.ended_at, timeZone);
  return s.ended_at ? `${times} · ${formatDuration(s.started_at, s.ended_at)}` : times;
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
export function pastSessionLine(s: { hostName: string | null; game_kind: string }): string {
  return [s.hostName ? `Hosted by ${s.hostName}` : null, gameLabel(s.game_kind)].filter((l): l is string => l !== null).join("\n");
}
