import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  ActionSheetIOS,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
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
  setGroupRules,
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
import { Badge } from "../../ui/Badge";
import { Card, Row, SectionTitle } from "../../ui/Card";
import { FormGroup } from "../../ui/FormGroup";
import { HeaderTextButton } from "../../ui/HeaderTextButton";
import { Screen } from "../../ui/Screen";
import { ErrorView, Loading } from "../../ui/StateViews";
import { TextField } from "../../ui/TextField";
import { colors, radius, space } from "../../ui/theme";
import {
  DEFAULT_TIERS,
  groupTiers,
  isDefaultTiers,
  MAX_TIER_BADGE,
  MAX_TIER_NAME,
  type Tier,
} from "../stats/tiers";
import { BankNoteField, GroupRules, HouseRulesField } from "./GroupRules";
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
  const [houseRules, setHouseRules] = useState(group.house_rules ?? "");
  const [bankNote, setBankNote] = useState(group.bank_difference_note ?? "");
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

  const [presetEditors, setPresetEditors] = useState<SessionStarters>(
    (group.preset_editors as SessionStarters | undefined) ?? "members",
  );
  const admins = members.filter((m) => m.role === "owner" || m.role === "admin");
  const others = members.filter((m) => m.role === "member");
  const tiersChanged = tiers.some(
    (t, i) => t.name !== savedTiers[i].name || t.badge !== savedTiers[i].badge,
  );

  function save() {
    void run(async () => {
      await updateGroupSettings(group.id, {
        name,
        currency,
        sessionStarters: starters,
        presetEditors,
      });
      if (description.trim() !== (group.description ?? ""))
        await setGroupDescription(group.id, description);
      if (
        houseRules.trim() !== (group.house_rules ?? "") ||
        bankNote.trim() !== (group.bank_difference_note ?? "")
      )
        await setGroupRules(group.id, { houseRules, bankDifferenceNote: bankNote });
      if (tiersChanged) {
        const cleaned = tiers.map(trimTier);
        await setGroupTiers(group.id, isDefaultTiers(cleaned) ? null : cleaned);
      }
    }, "Saved.");
  }

  function addAdmin() {
    if (others.length === 0) {
      Alert.alert("No one to add", "Everyone in the group is already an admin.");
      return;
    }
    const options = [...others.map((m) => `${m.displayName} (@${m.username})`), "Cancel"];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: "Make an admin", options, cancelButtonIndex: options.length - 1 },
      (i) => {
        const m = others[i];
        if (m) void run(() => setMemberRole(group.id, m.userId, "admin"), `${m.displayName} is an admin now.`);
      },
    );
  }

  function removeAdmin(m: GroupMember) {
    Alert.alert(`Remove ${m.displayName} as an admin?`, "They stay in the group as a member.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => void run(() => setMemberRole(group.id, m.userId, "member")),
      },
    ]);
  }

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          title: "Group settings",
          headerShown: true,
          headerRight: canManage
            ? () => <HeaderTextButton title="Save" bold busy={busy} onPress={save} />
            : undefined,
        }}
      />
      <View style={styles.picture}>
        {canManage ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change group picture"
            onPress={changePicture}
            disabled={busy}
          >
            <View style={styles.ring}>
              <Avatar name={group.name} path={group.avatar_url} bucket="group-pictures" size={80} />
            </View>
            <Text style={styles.edit}>{busy ? "…" : "Edit picture"}</Text>
          </Pressable>
        ) : (
          <View style={styles.ring}>
            <Avatar name={group.name} path={group.avatar_url} bucket="group-pictures" size={80} />
          </View>
        )}
      </View>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {canManage ? (
        <FormGroup>
          <TextField variant="row" label="Name" value={name} onChangeText={setName} maxLength={60} />
          <TextField
            variant="row"
            label="Description"
            value={description}
            onChangeText={setDescription}
            maxLength={300}
            multiline
            placeholder="What's this group about?"
          />
          <HouseRulesField value={houseRules} onChange={setHouseRules} />
          <BankNoteField value={bankNote} onChange={setBankNote} />
          <ChoiceRow
            label="Currency"
            options={COMMON_CURRENCIES}
            value={currency}
            onChange={setCurrency}
          />
        </FormGroup>
      ) : (
        <Card>
          {group.description ? <Text style={styles.description}>{group.description}</Text> : null}
          <GroupRules houseRules={group.house_rules} bankDifferenceNote={group.bank_difference_note} />
          <Row left="Currency" right={group.currency} />
        </Card>
      )}

      <SectionTitle>Permissions</SectionTitle>
      {canManage ? (
        <FormGroup>
          <ChoiceRow
            label="Who can start sessions"
            options={STARTERS}
            value={starters}
            onChange={setStarters}
            format={startersLabel}
          />
          <ChoiceRow
            label="Who can add presets and chips"
            options={STARTERS}
            value={presetEditors}
            onChange={setPresetEditors}
            format={startersLabel}
          />
        </FormGroup>
      ) : (
        <Card>
          <Row left="Who can start sessions" right={startersLabel(starters)} />
          <Row left="Who can add presets and chips" right={startersLabel(presetEditors)} />
        </Card>
      )}
      <Text style={styles.note}>
        Whoever added a preset or chip stack can still edit or remove it. Owners and admins can edit or remove any of them.
      </Text>

      <View style={styles.sectionLine}>
        <SectionTitle>Leaderboard tiers</SectionTitle>
        {canManage && !isDefaultTiers(tiers) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset to default"
            hitSlop={8}
            onPress={() => {
              setTiers(DEFAULT_TIERS.map((t) => ({ ...t })));
              void run(() => setGroupTiers(group.id, null), "Tiers reset.");
            }}
          >
            <Text style={styles.link}>Reset to default</Text>
          </Pressable>
        ) : null}
      </View>
      {canManage ? (
        <View style={styles.tiers}>
          {tiers.map((tier, i) => (
            <View key={i} style={[styles.tierRow, i > 0 && styles.divider]}>
              <TextInput
                value={tier.badge}
                onChangeText={(badge) => editTier(i, { badge })}
                maxLength={MAX_TIER_BADGE}
                accessibilityLabel={`${TIER_SHARES[i]} emoji`}
                style={[styles.tierInput, styles.tierBadge]}
              />
              <TextInput
                value={tier.name}
                onChangeText={(name) => editTier(i, { name })}
                maxLength={MAX_TIER_NAME}
                accessibilityLabel={`${TIER_SHARES[i]} name`}
                style={[styles.tierInput, styles.tierName]}
              />
              <Text style={styles.tierShare}>{TIER_SHARES[i]}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Card>
          {savedTiers.map((t, i) => (
            <Row key={i} left={`${t.badge} ${t.name}`} right={TIER_SHARES[i]} />
          ))}
        </Card>
      )}

      <View style={styles.sectionLine}>
        <SectionTitle>{`Admins · ${admins.filter((m) => m.role === "admin").length}`}</SectionTitle>
        {isOwner ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Add an admin" hitSlop={8} onPress={addAdmin}>
            <Text style={styles.link}>+ Add an admin</Text>
          </Pressable>
        ) : null}
      </View>
      <Card>
        {admins.map((m, i) => (
          <View key={m.userId} style={[styles.adminRow, i > 0 && styles.divider]}>
            <Avatar name={m.displayName} path={m.avatarUrl} size={36} />
            <View style={styles.flex}>
              <View style={styles.nameLine}>
                <Text style={styles.adminName}>{m.displayName}</Text>
                <Badge title={m.role === "owner" ? "Owner" : "Admin"} />
              </View>
              <Text style={styles.muted}>{m.userId === myId ? `@${m.username} · you` : `@${m.username}`}</Text>
            </View>
            {isOwner && m.role === "admin" ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${m.displayName} as an admin`}
                hitSlop={8}
                onPress={() => removeAdmin(m)}
              >
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
      </Card>

      <Pressable accessibilityRole="button" accessibilityLabel="Leave group" onPress={confirmLeave} style={styles.leave} hitSlop={8}>
        <Text style={styles.leaveText}>Leave group</Text>
      </Pressable>
    </Screen>
  );
}

/** A settings row that opens a sheet of choices: the label on the left, the choice and ▾ on the right. */
function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onChange,
  format = (v) => v,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange(value: T): void;
  format?: (value: T) => string;
}) {
  function open() {
    const names = [...options.map(format), "Cancel"];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: label, options: names, cancelButtonIndex: names.length - 1 },
      (i) => {
        if (i < options.length) onChange(options[i]);
      },
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${format(value)}`}
      onPress={open}
      style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
    >
      <Text style={styles.choiceLabel}>{label}</Text>
      <Text style={styles.choiceValue}>{`${format(value)} ▾`}</Text>
    </Pressable>
  );
}

const trimTier = (t: Tier): Tier => ({
  name: t.name.trim(),
  badge: t.badge.trim(),
});

const styles = StyleSheet.create({
  picture: { alignItems: "center", gap: 4, marginBottom: space.xs },
  ring: { borderWidth: 2, borderColor: colors.accent, borderRadius: 999, padding: 1, alignSelf: "center" },
  edit: { color: colors.accent, fontSize: 13.5, fontWeight: "700", textAlign: "center", marginTop: 4 },
  message: { color: colors.muted, textAlign: "center" },
  description: { color: colors.text, fontSize: 15, marginBottom: space.sm },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  sectionLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: space.xs },
  link: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  choice: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, paddingVertical: space.sm + 4 },
  pressed: { opacity: 0.6 },
  choiceLabel: { color: colors.text, fontSize: 16, flexShrink: 1 },
  choiceValue: { color: colors.text, fontSize: 16, fontWeight: "600", textAlign: "right" },
  tiers: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.md - 2 },
  tierRow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  tierInput: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: space.sm,
    paddingVertical: 7,
    color: colors.text,
    fontSize: 15.5,
    fontWeight: "700",
  },
  tierBadge: { width: 48, textAlign: "center" },
  tierName: { flex: 1 },
  tierShare: { color: colors.muted, fontSize: 13.5, width: 80, textAlign: "right" },
  adminRow: { flexDirection: "row", alignItems: "center", gap: space.sm + 4, paddingVertical: space.sm },
  flex: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: space.sm },
  adminName: { color: colors.text, fontSize: 16, fontWeight: "600" },
  muted: { color: colors.muted, fontSize: 13.5 },
  remove: { color: colors.muted, fontSize: 14, fontWeight: "700" },
  leave: { alignItems: "center", paddingVertical: space.sm },
  leaveText: { color: colors.loss, fontSize: 16, fontWeight: "700" },
});
