import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { listGuestClaims } from "../../api/claims";
import { answerDebtPayment, listDebts } from "../../api/debts";
import { approveJoinRequest, listMyGroups, listMyJoinRequests } from "../../api/groups";
import { listGameNights } from "../../api/nights";
import { toApiError } from "../../api/rpc";
import { gamesForSession, getMyLiveSession, loadSession } from "../../api/sessions";
import { getMyResults, type MyResultRow } from "../../api/stats";
import { useAuth } from "../../lib/auth";
import { formatMoney } from "../../lib/money";
import { useAsync } from "../../lib/useAsync";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { EmptyState } from "../../ui/EmptyState";
import { groupReason, listSuggestedGroups } from "../../api/groupSearch";
import { FollowGroupPill, GroupLine, useFollowGroup } from "../search/GroupRows";
import { SkeletonBlock } from "../../ui/Skeleton";
import { Screen } from "../../ui/Screen";
import { TurnOnNotifications } from "./TurnOnNotifications";
import { NeedsYou, type NeedsYouItem } from "./NeedsYou";
import { colors, radius, space } from "../../ui/theme";
import { tabHref } from "../debts/DebtsScreen";
import { debtErrorText, groupTabs, reminderFor, tabPayments } from "../debts/tabs";
import { groupErrorText } from "../groups/messages";
import { AnswerButtons } from "../nights/AnswerButtons";
import { NightCard } from "../nights/NightCard";
import { nightDay, seatsLeftText } from "../nights/nightText";

/** "4 people" / "1 person". */
export function peopleCount(n: number): string {
  return `${n} ${n === 1 ? "person" : "people"}`;
}

/** The gold + on the Games tab: opens Add a group, to create a group or join one with an invite code. */
export function addGroup() {
  router.push("/group/new");
}

/** Your all-time net in each group, in that group's currency (only finished sessions count). */
export function netByGroup(rows: MyResultRow[]): Map<string, number> {
  const nets = new Map<string, number>();
  for (const r of rows) {
    if (r.is_personal) continue;
    nets.set(r.group_id, (nets.get(r.group_id) ?? 0) + r.result_cents);
  }
  return nets;
}

/** "1:42:18": hours, minutes and seconds since a time. */
export function clockSince(startedAt: Date, now: Date): string {
  const total = Math.max(0, Math.floor((now.getTime() - startedAt.getTime()) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

const roleBadge: Record<string, string | undefined> = { owner: "Owner", admin: "Admin" };

/**
 * The Games tab, the same for hosts and players. The gold + in the top bar creates or joins a
 * group. "Needs you" lists what's waiting on you: people asking to join groups you run, and
 * numbers to approve in a session you host, payments to confirm, debts to pay, and games you
 * haven't answered. A live session you're in gets a hero card with its running clock, "Coming
 * up" the games scheduled in your groups. Then each group: picture, name with your role
 * (or LIVE), who's in it, and your all-time net there.
 */
export function HomeScreen() {
  const groups = useAsync(listMyGroups, []);
  const liveSession = useAsync(getMyLiveSession, []);
  const results = useAsync(() => getMyResults(), []);

  const { profile } = useAuth();
  const myId = profile?.id;
  const requests = useAsync(listMyJoinRequests, []);
  const claims = useAsync(() => listGuestClaims(), []);
  const nights = useAsync(() => listGameNights(), []);
  const toApprove = useAsync(() => countToApprove(myId), [myId]);
  const debts = useAsync(async () => groupTabs(await listDebts()), []);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void requests.reload();
      void nights.reload();
      void toApprove.reload();
      void claims.reload();
      void debts.reload();
      void groups.reload();
      void liveSession.reload();
      void results.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const nets = results.data ? netByGroup(results.data) : null;
  const live = liveSession.data;

  async function approve(groupId: string, userId: string) {
    setBusy(userId);
    try {
      await approveJoinRequest(groupId, userId);
      await Promise.all([requests.reload(), groups.reload()]);
    } catch (e) {
      Alert.alert("Couldn't approve that", groupErrorText(toApiError(e).code));
    } finally {
      setBusy(null);
    }
  }

  async function confirmPayment(batch: string) {
    setBusy(batch);
    try {
      await answerDebtPayment(batch, true);
    } catch (e) {
      Alert.alert("Couldn't confirm that", debtErrorText(toApiError(e).code));
    } finally {
      await debts.reload();
      setBusy(null);
    }
  }

  const now = new Date();
  const waiting = toApprove.data;
  const upcoming = nights.data ?? [];
  const needs: NeedsYouItem[] = [
    ...(waiting?.asked
      ? [
          {
            key: "asked",
            title: waiting.asked,
            detail: `At the table in ${waiting.groupName}`,
            onPress: () => router.push(`/session/${waiting.sessionId}`),
          },
        ]
      : []),
    ...(waiting && waiting.count > 0
      ? [
          {
            key: "approve",
            title: `${waiting.count} ${waiting.count === 1 ? "number" : "numbers"} to approve`,
            detail: `At the table in ${waiting.groupName}`,
            onPress: () => router.push(`/session/${waiting.sessionId}`),
          },
        ]
      : []),
    ...(requests.data ?? []).map((r) => ({
      key: `join:${r.groupId}:${r.userId}`,
      title: `${r.displayName || r.username} wants to join`,
      detail: r.groupName,
      onPress: () => router.push(`/group/${r.groupId}/invite`),
      action: { title: "Approve", busy: busy === r.userId, onPress: () => void approve(r.groupId, r.userId) },
    })),
    // Your own claim waits on them, not on you.
    ...(claims.data ?? [])
      .filter((c) => c.userId !== myId)
      .map((c) => ({
        key: `claim:${c.groupId}:${c.userId}`,
        title: `${c.userName} says they were ${c.guestName}`,
        detail: c.groupName,
        onPress: () => router.push(`/group/${c.groupId}/members?tab=guests`),
      })),
    // People saying they've paid you.
    ...(debts.data ?? [])
      .filter((t) => t.creditorUser === myId)
      .flatMap((t) =>
        tabPayments(t)
          .filter((p) => !p.confirmed)
          .map((p) => ({
            key: `paid:${p.batch}`,
            title: `${t.debtorName} says they paid you ${formatMoney(p.cents, t.currency)}`,
            detail: t.groupName,
            onPress: () => router.push(tabHref(t)),
            action: { title: "Confirm", busy: busy === p.batch, onPress: () => void confirmPayment(p.batch) },
          })),
      ),
    ...(debts.data ?? []).flatMap((t) => {
      const why = reminderFor(t, now);
      return why
        ? [{ key: `owe:${t.key}`, title: `You owe ${t.creditorName} ${formatMoney(t.leftCents, t.currency)}`, detail: `${t.groupName} · ${why}`, onPress: () => router.push(tabHref(t)) }]
        : [];
    }),
    ...upcoming
      .filter((n) => n.myAnswer === null)
      .map((n) => ({
        key: `night:${n.id}`,
        title: `${nightDay(n.startsAt, new Date())}: are you in?`,
        detail: [n.groupName, seatsLeftText(n)].filter(Boolean).join(" · "),
        onPress: () => router.push(`/night/${n.id}`),
        below: <AnswerButtons nightId={n.id} answer={null} onAnswered={nights.reload} />,
      })),
  ];

  return (
    <Screen scroll>
      <NeedsYou items={needs} />
      {groups.data && groups.data.length > 0 ? <TurnOnNotifications /> : null}
      {live ? <LiveCard sessionId={live.sessionId} groupName={live.groupName} startedAt={live.startedAt} avatarPath={groups.data?.find((g) => g.id === live.groupId)?.avatar_url} /> : null}
      {upcoming.length > 0 ? <Text style={styles.sectionTitle}>Coming up</Text> : null}
      {upcoming.map((n) => (
        <NightCard key={n.id} night={n} myId={myId} />
      ))}
      {!groups.data && !groups.error ? (
        <View style={styles.list} accessible accessibilityLabel="Loading">
          {[0, 1, 2].map((i) => (
            <View key={i} style={[styles.card, styles.skeleton]}>
              <SkeletonBlock width={44} height={44} round />
              <View style={styles.flex}>
                <SkeletonBlock width="55%" height={14} />
                <View style={styles.gap} />
                <SkeletonBlock width="75%" height={12} />
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {groups.error ? <Text style={styles.muted}>Couldn’t load your groups. Pull back to this tab to try again.</Text> : null}
      {groups.data && groups.data.length === 0 ? (
        <EmptyState
          emoji="🏠"
          title="No groups yet"
          text="A group is your home game: the people you play with, their sessions and a leaderboard. Create one, or tap + to join with a friend's invite code."
          action={{ title: "Create a group", onPress: () => router.push("/group/new") }}
        />
      ) : null}
      {groups.data && groups.data.length > 0 ? (
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{`Your groups · ${groups.data.length}`}</Text>
          <Text style={styles.muted}>All time</Text>
        </View>
      ) : null}
      {(groups.data ?? []).map((g) => {
        const net = nets?.get(g.id);
        const badge = roleBadge[g.myRole];
        return (
          <Card key={g.id} onPress={() => router.push(`/group/${g.id}`)} label={g.hasLiveSession ? `${g.name}, live session now` : g.name}>
            <View style={styles.groupCard}>
              <View style={[styles.ring, g.hasLiveSession && styles.ringLive]}>
                <Avatar name={g.name} path={g.avatar_url} bucket="group-pictures" size={44} />
              </View>
              <View style={styles.flex}>
                <View style={styles.nameLine}>
                  <Text style={styles.groupName} numberOfLines={1}>
                    {g.name}
                  </Text>
                  {g.hasLiveSession ? <Text style={[styles.badge, styles.badgeLive]}>LIVE</Text> : null}
                  {badge ? <Text style={styles.badge}>{badge}</Text> : null}
                </View>
                {/* As many names as fit on one line; the rest trail off with "…". */}
                <Text style={styles.names} numberOfLines={1}>
                  {`${peopleCount(g.memberNames.length)} · ${g.memberNames.join(", ")}`}
                </Text>
                {nets ? (
                  <Text style={styles.names}>
                    {net === undefined ? (
                      "No finished games yet"
                    ) : (
                      <>
                        {"Your net "}
                        <Text style={[styles.net, { color: net > 0 ? colors.win : net < 0 ? colors.loss : colors.text }]}>
                          {formatMoney(net, g.currency, { sign: true })}
                        </Text>
                      </>
                    )}
                  </Text>
                ) : null}
              </View>
              <Text style={styles.chevron}>›</Text>
            </View>
          </Card>
        );
      })}
      <SuggestedGroups />
    </Screen>
  );
}

/** Up to three public groups your friends play in or follow, under your own groups, with See all opening Find. */
function SuggestedGroups() {
  const suggested = useAsync(() => listSuggestedGroups(3).catch(() => []), []);
  const follow = useFollowGroup();
  const groups = suggested.data ?? [];
  if (groups.length === 0) return null;
  return (
    <>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>Suggested groups</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="See all suggested groups" onPress={() => router.push("/find")} hitSlop={8}>
          <Text style={styles.seeAll}>See all</Text>
        </Pressable>
      </View>
      <View style={styles.suggestions}>
        {groups.map((g, i) => (
          <GroupLine key={g.id} group={g} reason={groupReason(g)} first={i === 0} right={<FollowGroupPill group={g} state={follow} />} />
        ))}
      </View>
    </>
  );
}

/** What the live session you're in is waiting on you for: numbers to approve if you help run it, or something only you can answer, or null when it's nothing (or not yours to run). */
export async function countToApprove(myId: string | undefined): Promise<{ sessionId: string; groupName: string; count: number; asked: string | null } | null> {
  const live = await getMyLiveSession();
  if (!live || !myId) return null;
  const data = await loadSession(live.sessionId);
  const games = gamesForSession(data.session);
  const view = { ...data, myUserId: myId };
  const asked = games.map((g) => g.askedOfYou?.(view) ?? null).find((a) => a !== null) ?? null;
  const runs = data.session.owner_id === myId || data.session.bank_id === myId || data.cohosts.some((c) => c.userId === myId);
  const count = runs ? games.reduce((n, g) => n + (g.waitingOnHost?.(view) ?? 0), 0) : 0;
  return count > 0 || asked ? { sessionId: live.sessionId, groupName: live.groupName, count, asked } : null;
}

/** The live session you're in (playing, or running it without a seat), Stats-hero style: the group, a LIVE badge, and a running clock. */
function LiveCard({ sessionId, groupName, startedAt, avatarPath }: { sessionId: string; groupName: string; startedAt: string; avatarPath?: string | null }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const started = new Date(startedAt);
  return (
    <View style={[styles.card, styles.liveCard]}>
      <View style={styles.groupCard}>
        <View style={[styles.ring, styles.ringLive]}>
          <Avatar name={groupName} path={avatarPath} size={44} bucket="group-pictures" />
        </View>
        <View style={styles.flex}>
          <View style={styles.nameLine}>
            <Text style={styles.groupName} numberOfLines={1}>
              {groupName}
            </Text>
            <Text style={[styles.badge, styles.badgeLive]}>● LIVE</Text>
          </View>
          <Text style={styles.names}>{`Started ${started.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`}</Text>
        </View>
      </View>
      <Text style={styles.label}>Session clock</Text>
      <Text style={styles.clock} accessibilityLabel={`Running for ${clockSince(started, now)}`}>
        {clockSince(started, now)}
      </Text>
      <Button title="Back to the table" onPress={() => router.push(`/session/${sessionId}`)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { height: space.xs + 2 },
  list: { gap: space.md },
  card: {
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  skeleton: { flexDirection: "row", alignItems: "center", gap: space.md },
  liveCard: { borderColor: "#2F5A3E" },
  groupCard: { flexDirection: "row", alignItems: "center", gap: space.md },
  ring: { borderWidth: 2, borderColor: colors.accent, borderRadius: 999, padding: 1 },
  ringLive: { borderColor: colors.win },
  nameLine: { flexDirection: "row", alignItems: "center", gap: space.sm },
  groupName: { color: colors.text, fontSize: 17, fontWeight: "700", flexShrink: 1 },
  badge: {
    color: colors.accent,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    overflow: "hidden",
  },
  badgeLive: { color: colors.win, borderColor: colors.win },
  names: { color: colors.muted, fontSize: 14, marginTop: 2 },
  net: { fontWeight: "700", fontVariant: ["tabular-nums"] },
  chevron: { color: colors.muted, fontSize: 22 },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  sectionTitle: { color: colors.muted, fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6 },
  seeAll: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  suggestions: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  muted: { color: colors.muted, fontSize: 14 },
  label: { color: colors.muted, fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6, marginTop: space.xs },
  clock: { color: colors.text, fontSize: 44, fontWeight: "800", fontVariant: ["tabular-nums"] },
});
