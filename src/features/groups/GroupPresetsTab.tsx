import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  copyChipStack,
  deleteChipStack,
  listChipStacks,
  listGroupChipStacks,
  type ChipStack,
  type GroupChipStack,
} from '../../api/chipStacks';
import { copyPreset, deletePreset, listGroupPresets, listMyPresets, type GroupPreset, type MyPreset } from '../../api/presets';
import { toApiError } from '../../api/rpc';
import type { Group } from '../../api/types';
import { standardStackCents } from '../../games/poker_cash/chips';
import { ChipStackView } from '../../games/poker_cash/ChipStackView';
import { describePokerSettings, type PokerSettings } from '../../games/poker_cash/settings';
import { useAsync } from '../../lib/useAsync';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { HeaderAddButton } from '../../ui/HeaderAddButton';
import { IconButton } from '../../ui/IconButton';
import { PickListAdd } from '../../ui/PickList';
import { Pill } from '../../ui/Pill';
import { ScoreBoard } from '../../ui/ScoreBoard';
import { SkeletonCard } from '../../ui/Skeleton';
import { colors, radius, space } from '../../ui/theme';
import { stackBadge } from '../chips/ChipToolScreen';
import { presetRows } from '../presets/PresetsScreen';

type Role = 'owner' | 'admin' | 'member';

/** Whether you can add presets and chip stacks to this group (its "Who can add" setting). */
export function canAddGroupItems(group: Pick<Group, 'preset_editors'>, role: Role | undefined): boolean {
  if (!role) return false;
  return group.preset_editors !== 'admins' || role === 'owner' || role === 'admin';
}

/** Whether you can change or remove one: you added it, or you're an owner or admin. */
export function canEditGroupItem(addedBy: string | null, myId: string | undefined, role: Role | undefined): boolean {
  return role === 'owner' || role === 'admin' || (!!myId && addedBy === myId);
}

/** "Added by you", "Added by Manav", or nothing for someone who's deleted their account. */
export function addedByLine(addedBy: string | null, addedByName: string | null, myId: string | undefined): string | null {
  if (addedBy && addedBy === myId) return 'Added by you';
  return addedByName ? `Added by ${addedByName}` : null;
}

/** The names already in the group, for "In group" on the add sheet. */
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A group's Presets tab, next to Leaderboard and Sessions: the group's presets, then its chip
 * stacks, each card saying who added it. The gold + on each heading opens a sheet to copy
 * one of yours in or make a new one (if the group lets you add). ••• has Edit and Remove
 * (for whoever added it, owners and admins) and Save a copy to your own list.
 */
export function GroupPresetsTab({ group, myId, role }: { group: Group; myId: string | undefined; role: Role | undefined }) {
  const lists = useAsync(async () => {
    const [presets, stacks] = await Promise.all([listGroupPresets(group.id), listGroupChipStacks(group.id)]);
    return { presets, stacks };
  }, [group.id]);
  const [adding, setAdding] = useState<'preset' | 'stack' | null>(null);
  useFocusEffect(
    useCallback(() => {
      void lists.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (lists.loading && !lists.data) {
    return (
      <>
        <SkeletonCard lines={1} block={70} />
        <SkeletonCard lines={1} block={70} />
      </>
    );
  }
  if (!lists.data) {
    return <EmptyState emoji="⚠️" title="Couldn't load the presets" text="Check your connection and try again." action={{ title: 'Try again', onPress: () => void lists.reload() }} />;
  }
  const { presets, stacks } = lists.data;
  const canAdd = canAddGroupItems(group, role);

  function presetMenu(p: GroupPreset) {
    const canEdit = canEditGroupItem(p.created_by, myId, role);
    Alert.alert(p.name, undefined, [
      ...(canEdit ? [{ text: 'Edit', onPress: () => router.push(`/group/${group.id}/preset?preset=${p.id}`) }] : []),
      { text: 'Save a copy to my presets', onPress: () => void saveCopy(() => copyPreset(p.id), `${p.name} is in your presets now.`) },
      ...(canEdit ? [{ text: 'Remove from group', style: 'destructive' as const, onPress: () => void remove(() => deletePreset(p.id)) }] : []),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  function stackMenu(st: GroupChipStack) {
    const canEdit = canEditGroupItem(st.addedBy, myId, role);
    Alert.alert(st.name, undefined, [
      ...(canEdit ? [{ text: 'Edit', onPress: () => router.push(`/group/${group.id}/stack?stack=${st.id}`) }] : []),
      { text: 'Save a copy to my chip stacks', onPress: () => void saveCopy(() => copyChipStack(st.id), `${st.name} is in your chip stacks now.`) },
      ...(canEdit ? [{ text: 'Remove from group', style: 'destructive' as const, onPress: () => void remove(() => deleteChipStack(st.id)) }] : []),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  async function saveCopy(action: () => Promise<unknown>, done: string) {
    try {
      await action();
      Alert.alert('Saved', done);
    } catch {
      Alert.alert("Couldn't save a copy", 'Check your connection and try again.');
    }
  }

  async function remove(action: () => Promise<unknown>) {
    try {
      await action();
      await lists.reload();
    } catch (e) {
      Alert.alert(
        "Couldn't remove it",
        toApiError(e).code === 'not_allowed' ? 'Only whoever added it, or an owner or admin, can.' : 'Check your connection and try again.',
      );
    }
  }

  const heading = (title: string, kind: 'preset' | 'stack') => (
    <View style={styles.sectionLine}>
      <SectionTitle>{title}</SectionTitle>
      {canAdd ? (
        <HeaderAddButton label={kind === 'preset' ? 'Add a preset for the group' : 'Add a chip stack for the group'} onPress={() => setAdding(kind)} />
      ) : null}
    </View>
  );

  const sheet = adding ? (
    <AddToGroupSheet
      kind={adding}
      group={group}
      presetNames={presets.map((p) => p.name)}
      stackNames={stacks.map((s) => s.name)}
      onAdded={() => void lists.reload()}
      onClose={() => setAdding(null)}
    />
  ) : null;

  if (presets.length === 0 && stacks.length === 0) {
    return (
      <>
        <EmptyState
          emoji="🃏"
          title="No group presets yet"
          text={
            canAdd
              ? "Add the group's usual stakes and chips once, and anyone here can pick them when they start a session."
              : "The group's owner and admins can add presets and chip stacks for everyone to start sessions with."
          }
          action={canAdd ? { title: 'Add a preset', onPress: () => setAdding('preset') } : undefined}
        />
        {canAdd ? <PickListAdd title="Add a chip stack" onPress={() => setAdding('stack')} /> : null}
        {sheet}
      </>
    );
  }

  return (
    <>
      {heading(`Presets · ${presets.length}`, 'preset')}
      {presets.length === 0 && canAdd ? <PickListAdd title="Add a preset" onPress={() => setAdding('preset')} /> : null}
      {presets.map((p) => {
        const settle = p.money_mode === 'settle';
        const who = addedByLine(p.created_by, p.addedByName, myId);
        return (
          <Card key={p.id}>
            <View style={styles.head}>
              <View style={styles.flex}>
                <View style={styles.nameLine}>
                  <Text style={styles.name} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Badge title={settle ? 'Settle up' : 'Bank'} tone={settle ? 'muted' : 'gold'} />
                </View>
                {who ? <Text style={styles.detail}>{who}</Text> : null}
              </View>
              <IconButton symbol="ellipsis" fallback="•••" label={`More for ${p.name}`} onPress={() => presetMenu(p)} size={20} tint={colors.muted} />
            </View>
            <ScoreBoard rows={presetRows(p, group.currency)} />
          </Card>
        );
      })}
      {heading(`Chip stacks · ${stacks.length}`, 'stack')}
      {stacks.length === 0 && canAdd ? <PickListAdd title="Add a chip stack" onPress={() => setAdding('stack')} /> : null}
      {stacks.map((st) => {
        const who = addedByLine(st.addedBy, st.addedByName, myId);
        return (
          <Card key={st.id}>
            <View style={styles.head}>
              <View style={styles.flex}>
                <View style={styles.nameLine}>
                  <Text style={styles.name} numberOfLines={1}>
                    {st.name}
                  </Text>
                  <Badge title={stackBadge(st.chips)} tone={standardStackCents(st.chips) === undefined ? 'muted' : 'gold'} />
                </View>
                {who ? <Text style={styles.detail}>{who}</Text> : null}
              </View>
              <IconButton symbol="ellipsis" fallback="•••" label={`More for ${st.name}`} onPress={() => stackMenu(st)} size={20} tint={colors.muted} />
            </View>
            <View style={styles.strip}>
              <ChipStackView chips={st.chips} spread />
            </View>
          </Card>
        );
      })}
      {sheet}
    </>
  );
}

/**
 * The sheet behind the Presets tab's gold +: copy one of your own presets (or chip stacks)
 * in with one tap, those already in the group say so, or make a new one on the usual form.
 */
function AddToGroupSheet({
  kind,
  group,
  presetNames,
  stackNames,
  onAdded,
  onClose,
}: {
  kind: 'preset' | 'stack';
  group: Group;
  presetNames: string[];
  stackNames: string[];
  onAdded(): void;
  onClose(): void;
}) {
  const mine = useAsync<(MyPreset | ChipStack)[]>(() => (kind === 'preset' ? listMyPresets() : listChipStacks()), [kind]);
  const [added, setAdded] = useState<string[]>([]);
  const [working, setWorking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const inGroup = kind === 'preset' ? presetNames : stackNames;
  const noun = kind === 'preset' ? 'preset' : 'chip stack';

  async function add(item: MyPreset | ChipStack) {
    setWorking(item.id);
    setProblem(null);
    try {
      if (kind === 'preset') await copyPreset(item.id, group.id);
      else await copyChipStack(item.id, group.id);
      setAdded((a) => [...a, item.id]);
      onAdded();
    } catch (e) {
      setProblem(
        toApiError(e).code === 'not_allowed'
          ? "In this group, only the owner and admins can add presets and chips."
          : `Couldn't add the ${noun}. Check your connection and try again.`,
      );
    } finally {
      setWorking(null);
    }
  }

  function makeNew() {
    onClose();
    router.push(`/group/${group.id}/${kind}`);
  }

  const detail = (item: MyPreset | ChipStack) =>
    'chips' in item ? stackBadge(item.chips) : describePokerSettings(item.settings as PokerSettings, group.currency);

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          {`Add a ${noun} for the group`}
        </Text>
        <Text style={styles.message}>{`Everyone in ${group.name} can pick it when they start a session.`}</Text>
        {mine.data && mine.data.length > 0 ? (
          <>
            <Text style={styles.section}>Copy one of yours</Text>
            <View style={styles.card}>
              {mine.data.map((item, i) => {
                const already = added.includes(item.id) || inGroup.some((n) => sameName(n, item.name));
                return (
                  <View key={item.id} style={[styles.row, i > 0 && styles.divider]}>
                    <View style={styles.flex}>
                      <Text style={styles.rowName}>{item.name}</Text>
                      <Text style={styles.detail}>{detail(item)}</Text>
                    </View>
                    {already ? (
                      <Text style={styles.inGroup}>In group</Text>
                    ) : (
                      <Pill title="Add" primary busy={working === item.id} onPress={() => void add(item)} label={`Add ${item.name} to the group`} />
                    )}
                  </View>
                );
              })}
            </View>
          </>
        ) : null}
        {mine.loading && !mine.data ? <Text style={styles.detail}>{`Loading your ${noun}s…`}</Text> : null}
        {problem ? <Text style={styles.error}>{problem}</Text> : null}
        <PickListAdd title={kind === 'preset' ? 'Make a new preset' : 'Make a new chip stack'} onPress={makeNew} />
        <Button title="Done" variant="secondary" onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sectionLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  detail: { color: colors.muted, fontSize: 13.5 },
  strip: { borderRadius: radius.sm, backgroundColor: colors.background, paddingVertical: space.sm + 4, paddingHorizontal: space.sm },
  sheet: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
  title: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: space.sm },
  message: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  section: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.md - 2,
    paddingVertical: space.xs,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  inGroup: { color: colors.muted, fontSize: 14, fontWeight: '800', paddingHorizontal: space.sm },
  error: { color: colors.danger, fontSize: 14 },
});
