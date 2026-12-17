import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  ActionSheetIOS,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  pickAvatar,
  removeGroupPicture,
  setGroupPicture,
} from "../../api/avatars";

import {
  getGroup,
  leaveGroup,
  listGroupMembers,
  setGroupDescription,
  setGroupTiers,
  setMemberRole,
  updateGroupSettings,
} from "../../api/groups";
import { toApiError } from "../../api/rpc";
import type { Group, GroupMember, SessionStarters } from "../../api/types";
import { useAuth } from "../../lib/auth";
import { COMMON_CURRENCIES } from "../../lib/currencies";
import { useAsync } from "../../lib/useAsync";
import { Avatar } from "../../ui/Avatar";
import { Button } from "../../ui/Button";
import { Card, Row, SectionTitle } from "../../ui/Card";
import { Chips } from "../../ui/Chips";
import { Screen } from "../../ui/Screen";
import { ErrorView, Loading } from "../../ui/StateViews";
import { TextField } from "../../ui/TextField";
import { colors, space } from "../../ui/theme";
import {
  DEFAULT_TIERS,
  groupTiers,
  isDefaultTiers,
  MAX_TIER_BADGE,
  MAX_TIER_NAME,
  type Tier,
} from "../stats/tiers";
import { groupErrorText } from "./messages";

/** What share of the ranked players each tier holds, best first. */
const TIER_SHARES = [
  "Top 20%",
  "Next 20%",
  "Middle 20%",
  "Next 20%",
  "Bottom 20%",
] as const;

const STARTERS: readonly SessionStarters[] = ["members", "admins"];
const startersLabel = (s: SessionStarters) =>
  s === "members" ? "Any member" : "Owner and admins";

export function GroupSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const state = useAsync(async () => {
    const [group, members] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
    ]);
    return { group, members };
  }, [id]);

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  return (
    <SettingsForm
      group={state.data.group}
      members={state.data.members}
      myId={profile?.id}
      reload={state.reload}
    />
  );
}

function SettingsForm({
  group,
  members,
  myId,
  reload,
}: {
  group: Group;
  members: GroupMember[];
  myId: string | undefined;
  reload(): Promise<void>;
}) {
  const [name, setName] = useState(group.name);
  const [currency, setCurrency] = useState(group.currency);
  const [description, setDescription] = useState(group.description ?? "");
  const [starters, setStarters] = useState<SessionStarters>(
    group.session_starters as SessionStarters,
  );
  const savedTiers = groupTiers(group.tiers);
  const [tiers, setTiers] = useState<Tier[]>(() =>
    savedTiers.map((t) => ({ ...t })),
  );
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const myRole = members.find((m) => m.userId === myId)?.role;
  const canManage = myRole === "owner" || myRole === "admin";
  const isOwner = myRole === "owner";

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      if (done) setMessage(done);
      await reload();
    } catch (e) {
      setMessage(groupErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  function editTier(index: number, change: Partial<Tier>) {
    setTiers((all) =>
      all.map((t, i) => (i === index ? { ...t, ...change } : t)),
    );
  }

  function changePicture() {
    const has = !!group.avatar_url;
    const options = [
      "Choose a photo",
      ...(has ? ["Remove photo"] : []),
      "Cancel",
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: "Group picture",
        options,
        cancelButtonIndex: options.length - 1,
        destructiveButtonIndex: has ? 1 : undefined,
      },
      (i) => {
        if (i === 0) {
          void (async () => {
            const picked = await pickAvatar();
            if (picked)
              await run(() =>
                setGroupPicture(group.id, picked, group.avatar_url),
              );
          })();
        } else if (has && i === 1) {
          void run(() => removeGroupPicture(group.id, group.avatar_url));
        }
      },
    );
  }

  function confirmLeave() {
    Alert.alert(
      "Leave this group?",
      "Your past results stay in the group history.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Leave",
          style: "destructive",
          onPress: () =>
            void run(async () => {
              await leaveGroup(group.id);
              router.replace("/");
            }),
        },
      ],
    );
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: "Group settings", headerShown: true }} />
      <View style={styles.picture}>
        {canManage ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change group picture"
            onPress={changePicture}
            disabled={busy}
          >
            <Avatar
              name={group.name}
              path={group.avatar_url}
              bucket="group-pictures"
              size={88}
            />
            <Text style={styles.edit}>{busy ? "…" : "Edit"}</Text>
          </Pressable>
        ) : (
          <Avatar
            name={group.name}
            path={group.avatar_url}
            bucket="group-pictures"
            size={88}
          />
        )}
      </View>
      {canManage ? (
        <>
          <TextField
            label="Group name"
            value={name}
            onChangeText={setName}
            maxLength={60}
          />
          <TextField
            label="Description"
            value={description}
            onChangeText={setDescription}
            maxLength={300}
            multiline
            placeholder="What's this group about?"
            hint={`${description.length}/300`}
          />
          <Chips
            label="Currency"
            options={COMMON_CURRENCIES}
            value={currency as (typeof COMMON_CURRENCIES)[number]}
            onChange={setCurrency}
          />
          <Chips
            label="Who can start sessions"
            options={STARTERS}
            value={starters}
            onChange={setStarters}
            format={startersLabel}
          />
          <Button
            title="Save"
            busy={busy}
            onPress={() =>
              void run(async () => {
                await updateGroupSettings(group.id, {
                  name,
                  currency,
                  sessionStarters: starters,
                });
                if (description.trim() !== (group.description ?? ""))
                  await setGroupDescription(group.id, description);
              }, "Saved.")
            }
          />
        </>
      ) : (
        <Card>
          {group.description ? (
            <Text style={styles.description}>{group.description}</Text>
          ) : null}
          <Row left="Currency" right={group.currency} />
          <Row
            left="Who can start sessions"
            right={startersLabel(group.session_starters as SessionStarters)}
          />
        </Card>
      )}
      {message ? <Text style={{ color: colors.muted }}>{message}</Text> : null}

      <SectionTitle>Leaderboard tiers</SectionTitle>
      {canManage ? (
        <>
          <Card>
            {tiers.map((tier, i) => (
              <View key={i} style={styles.tierRow}>
                <View style={styles.tierBadge}>
                  <TextField
                    label="Emoji"
                    value={tier.badge}
                    onChangeText={(badge) => editTier(i, { badge })}
                    maxLength={MAX_TIER_BADGE}
                    accessibilityLabel={`${TIER_SHARES[i]} emoji`}
                  />
                </View>
                <View style={styles.tierName}>
                  <TextField
                    label={TIER_SHARES[i]}
                    value={tier.name}
                    onChangeText={(name) => editTier(i, { name })}
                    maxLength={MAX_TIER_NAME}
                    accessibilityLabel={`${TIER_SHARES[i]} name`}
                  />
                </View>
              </View>
            ))}
          </Card>
          <Button
            title="Save tiers"
            busy={busy}
            onPress={() =>
              void run(
                () =>
                  setGroupTiers(
                    group.id,
                    isDefaultTiers(tiers.map(trimTier))
                      ? null
                      : tiers.map(trimTier),
                  ),
                "Tiers saved.",
              )
            }
          />
          {!isDefaultTiers(tiers) ? (
            <Button
              title="Reset to default"
              variant="secondary"
              onPress={() => {
                setTiers(DEFAULT_TIERS.map((t) => ({ ...t })));
                void run(() => setGroupTiers(group.id, null), "Tiers reset.");
              }}
            />
          ) : null}
        </>
      ) : (
        <Card>
          {savedTiers.map((t, i) => (
            <Row key={i} left={`${t.badge} ${t.name}`} right={TIER_SHARES[i]} />
          ))}
        </Card>
      )}

      <SectionTitle>Game presets</SectionTitle>
      <Card
        onPress={() => router.push(`/group/${group.id}/presets`)}
        label="Game presets"
      >
        <Row
          left="Game presets"
          sub="Saved game setups, like Friday 10/20 NLH"
          right="›"
        />
      </Card>

      {isOwner ? (
        <>
          <SectionTitle>Admins</SectionTitle>
          <Card>
            {members
              .filter((m) => m.role !== "owner")
              .map((m) => (
                <Chips
                  key={m.userId}
                  label={`${m.displayName} (@${m.username})`}
                  options={["member", "admin"] as const}
                  value={m.role === "admin" ? "admin" : "member"}
                  onChange={(role) =>
                    void run(() => setMemberRole(group.id, m.userId, role))
                  }
                  format={(r) => (r === "admin" ? "Admin" : "Member")}
                />
              ))}
          </Card>
        </>
      ) : null}

      <Button title="Leave group" variant="danger" onPress={confirmLeave} />
    </Screen>
  );
}

const trimTier = (t: Tier): Tier => ({
  name: t.name.trim(),
  badge: t.badge.trim(),
});

const styles = StyleSheet.create({
  tierRow: { flexDirection: "row", gap: space.sm },
  tierBadge: { width: 80 },
  tierName: { flex: 1 },
  picture: { alignItems: "center", marginBottom: space.sm },
  edit: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 4,
  },
  description: { color: colors.text, fontSize: 15, marginBottom: space.sm },
});
