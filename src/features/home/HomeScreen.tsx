import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActionSheetIOS, Alert, StyleSheet, Text, View } from "react-native";

import { cleanInviteCode, listMyGroups, requestToJoin } from "../../api/groups";
import { toApiError } from "../../api/rpc";
import { getMyLiveSession } from "../../api/sessions";
import { getMyResults, type MyResultRow } from "../../api/stats";
import { formatMoney } from "../../lib/money";
import { useAsync } from "../../lib/useAsync";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { EmptyState } from "../../ui/EmptyState";
import { SkeletonBlock } from "../../ui/Skeleton";
import { Screen } from "../../ui/Screen";
import { colors, radius, space } from "../../ui/theme";
import { groupErrorText } from "../groups/messages";

/** "4 people" / "1 person". */
export function peopleCount(n: number): string {
  return `${n} ${n === 1 ? "person" : "people"}`;
}

/** Asks for a group's invite code, then sends a request to join (or opens it, if you're in). */
export function promptJoinGroup(problem?: string) {
  Alert.prompt(
    "Join a group",
    problem ??
      "Enter the 6-character invite code from the group's owner or admin.",
    [
      { text: "Cancel", style: "cancel" },
      {
        text: "Join",
        onPress: (text?: string) => {
          const code = cleanInviteCode(text ?? "");
          if (!code) {
            promptJoinGroup(
              "Invite codes are 6 letters and numbers, like K7QM3P.",
            );
            return;
          }
          requestToJoin(code).then(
            (r) => {
              if (r.status === "member") router.push(`/group/${r.groupId}`);
              else
                Alert.alert(
                  "Request sent",
                  `You've asked to join ${r.groupName}. It shows up here once an owner or admin approves.`,
                );
            },
            (e: unknown) =>
              Alert.alert("Couldn't join", groupErrorText(toApiError(e).code)),
          );
        },
      },
    ],
    "plain-text",
    "",
    "default",
  );
}

/** The gold + on the Groups tab: create a group, or join one with an invite code. */
export function addGroup() {
  ActionSheetIOS.showActionSheetWithOptions(
    { title: "Add a group", options: ["Create a group", "Join with an invite code", "Cancel"], cancelButtonIndex: 2 },
    (i) => {
      if (i === 0) router.push("/group/new");
      else if (i === 1) promptJoinGroup();
    },
  );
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
 * The Groups tab. The gold + in the top bar creates or joins a group. A live session you're
 * in gets a hero card with its running clock. Then each group: picture, name with your role
 * (or LIVE), who's in it, and your all-time net there.
 */
export function HomeScreen() {
  const groups = useAsync(listMyGroups, []);
  const liveSession = useAsync(getMyLiveSession, []);
  const results = useAsync(() => getMyResults(), []);

  useFocusEffect(
    useCallback(() => {
      void groups.reload();
      void liveSession.reload();
      void results.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const nets = results.data ? netByGroup(results.data) : null;
  const live = liveSession.data;

  return (
    <Screen scroll>
      {live ? <LiveCard sessionId={live.sessionId} groupName={live.groupName} startedAt={live.startedAt} avatarPath={groups.data?.find((g) => g.id === live.groupId)?.avatar_url} /> : null}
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
    </Screen>
  );
}

/** The live session you're in, Stats-hero style: the group, a LIVE badge, and a running clock. */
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
      <Text style={styles.label}>You’re at the table</Text>
      <Text style={styles.clock} accessibilityLabel={`Playing for ${clockSince(started, now)}`}>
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
  muted: { color: colors.muted, fontSize: 14 },
  label: { color: colors.muted, fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6, marginTop: space.xs },
  clock: { color: colors.text, fontSize: 44, fontWeight: "800", fontVariant: ["tabular-nums"] },
});
