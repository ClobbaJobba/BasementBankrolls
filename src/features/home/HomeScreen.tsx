import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";

import { cleanInviteCode, listMyGroups, requestToJoin } from "../../api/groups";
import { toApiError } from "../../api/rpc";
import { getMyLiveSession } from "../../api/sessions";
import { useAsync } from "../../lib/useAsync";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Card, Row } from "../../ui/Card";
import { Screen } from "../../ui/Screen";
import { colors, space } from "../../ui/theme";
import { Body, Title } from "../../ui/Title";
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

/** The Groups tab: join or create a group, your live session if any, and your groups. */
export function HomeScreen() {
  const groups = useAsync(listMyGroups, []);
  const liveSession = useAsync(getMyLiveSession, []);

  useFocusEffect(
    useCallback(() => {
      void groups.reload();
      void liveSession.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  return (
    <Screen scroll>
      <Title>Your groups</Title>
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button
            title="Join a group"
            variant="secondary"
            onPress={() => promptJoinGroup()}
          />
        </View>
        <View style={styles.flex}>
          <Button
            title="Create a group"
            onPress={() => router.push("/group/new")}
          />
        </View>
      </View>
      {liveSession.data ? (
        <Card
          onPress={() => router.push(`/session/${liveSession.data!.sessionId}`)}
          label="Back to your live session"
        >
          <Row
            left="You're in a live session"
            sub={liveSession.data.groupName}
            right="Open"
          />
        </Card>
      ) : null}
      {groups.data && groups.data.length === 0 ? (
        <Body muted>
          No groups yet. Create one, or join with an invite code from a friend.
        </Body>
      ) : null}
      {(groups.data ?? []).map((g) => (
        <Card
          key={g.id}
          onPress={() => router.push(`/group/${g.id}`)}
          label={g.hasLiveSession ? `${g.name}, live session now` : g.name}
        >
          <View style={styles.groupCard}>
            <Avatar
              name={g.name}
              path={g.avatar_url}
              bucket="group-pictures"
              size={44}
            />
            <View style={styles.flex}>
              <View style={styles.groupTop}>
                <Text style={styles.groupName} numberOfLines={1}>
                  {g.name}
                </Text>
                {g.hasLiveSession ? (
                  <View style={styles.live}>
                    <View style={styles.liveDot} />
                    <Text style={styles.liveText}>LIVE</Text>
                  </View>
                ) : null}
                <View style={styles.flex} />
                <Text style={styles.count}>
                  {peopleCount(g.memberNames.length)}
                </Text>
              </View>
              {/* As many names as fit on one line; the rest trail off with "…". */}
              <Text style={styles.names} numberOfLines={1}>
                {g.memberNames.join(", ")}
              </Text>
            </View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", gap: space.sm },
  flex: { flex: 1 },
  groupCard: { flexDirection: "row", alignItems: "center", gap: space.md },
  groupTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: space.sm,
  },
  groupName: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "700",
    flexShrink: 1,
  },
  count: { color: colors.muted, fontSize: 14 },
  live: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "center",
  },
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
  names: { color: colors.muted, fontSize: 14, marginTop: space.xs },
});
