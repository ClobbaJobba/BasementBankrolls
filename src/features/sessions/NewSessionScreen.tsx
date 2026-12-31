import { OFFENSIVE_TEXT } from '../../lib/offensive';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { getGroup, listGroupMembers } from '../../api/groups';
import { listChipStacks, listGroupChipStacks, saveChipStack, type ChipStack } from '../../api/chipStacks';
import type { Json } from '../../api/database.types';
import { listPaymentAccounts, type PaymentAccounts } from '../../api/paymentAccounts';
import { listGroupPresets, listMyPresets } from '../../api/presets';
import { toApiError } from '../../api/rpc';
import { getLastSetup, startSession } from '../../api/sessions';
import { MONEY_MODES, type GamePreset, type GroupMember, type MoneyMode } from '../../api/types';
import { paidByLabel, type PaidBy } from '../../games/poker_cash/bank';
import { chipsOf, standardStackCents, withChips, type PokerChip } from '../../games/poker_cash/chips';
import { ChipStackView } from '../../games/poker_cash/ChipStackView';
import { PaymentPicker } from '../../games/poker_cash/PaymentPicker';
import { acceptedPayments, DEFAULT_PAYMENTS, describePokerSettings, withoutCredit, type PokerSettings } from '../../games/poker_cash/settings';
import { liveGames } from '../../games/registry';
import type { GameKind } from '../../games/types';
import { formatMoney } from '../../lib/money';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { PickList, PickListAdd } from '../../ui/PickList';
import { ScoreBoard, type ScoreBoardRow } from '../../ui/ScoreBoard';
import { Screen } from '../../ui/Screen';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { TextField } from '../../ui/TextField';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { ChipRowsEditor } from '../chips/ChipRowsEditor';
import { chipsFromRows, standardStackFromRows, type ChipFormRow } from '../chips/chipForm';
import { nightDate, nightTime } from '../nights/nightText';
import { readPlan } from '../nights/plan';
import { saveNight, schedule } from '../nights/scheduleActions';
import { canAddGroupItems } from '../groups/GroupPresetsTab';

/** Whether the host takes a seat, or only runs the table. */
export type HostSeat = 'playing' | 'hosting';
export const HOST_SEATS: readonly HostSeat[] = ['playing', 'hosting'];
export const hostSeatLabel = (h: HostSeat) => (h === 'playing' ? "I'm playing" : 'Just hosting');

/** The "no preset" choice in the preset picker. */
export const NO_PRESET = 'none';
/**
 * The chip choices besides saved stacks: a stack built here, or none. Chips are picked per
 * session, never from a preset: each home game has its own set, while presets are just stakes.
 */
export const CUSTOM_CHIPS = 'custom';
export const NO_CHIPS = 'none';

/** Where a pick list's presets or chip stacks come from: the group's (the default) or your own. */
export type ListSource = 'group' | 'mine';
export const LIST_SOURCES: readonly ListSource[] = ['group', 'mine'];

/** What the session will be played with, for the preview card. */
type PreviewChips =
  | { kind: 'stack'; name: string; colours: number; standardCents: number | undefined }
  | { kind: 'custom'; colours: number; standardCents: number | undefined }
  | { kind: 'none' };

/**
 * The card at the top of Start a session: the preset's name (or the game's), one line under
 * it, and scoreboard rows for the stakes and chips that fill in as you pick.
 */
export function startPreview(p: {
  gameLabel: string;
  poker: boolean;
  preset: Pick<GamePreset, 'name' | 'settings'> | null;
  /** Whose preset it is, for the line under the title. */
  presetSource?: ListSource;
  moneyMode: MoneyMode;
  chips: PreviewChips;
  currency: string;
  /** False when you host without a seat. */
  playing?: boolean;
  /** What a bank accepts. */
  payments?: readonly PaidBy[];
}): { title: string; line: string; rows: ScoreBoardRow[] } {
  const money = (c: number) => formatMoney(c, p.currency);
  const title = p.preset?.name ?? p.gameLabel;
  const whose = p.presetSource === 'group' ? ' · group preset' : p.presetSource === 'mine' ? ' · your preset' : '';
  const line = `${p.preset ? `${p.gameLabel}${whose}` : 'No preset'} · you'll host${p.playing === false ? ', not playing' : ''}`;
  if (!p.poker) return { title, line, rows: [] };
  const s = (p.preset?.settings ?? {}) as PokerSettings;
  const rows: ScoreBoardRow[] = [];
  if (s.smallBlindCents !== undefined && s.bigBlindCents !== undefined) {
    rows.push({ label: 'Blinds', value: `${money(s.smallBlindCents)} / ${money(s.bigBlindCents)}` });
  }
  const colours = (n: number) => `${n} colour${n === 1 ? '' : 's'}`;
  const chips = p.chips;
  // A stack's standard pile becomes the usual buy-in (withChips), so show that.
  const buyIn = chips.kind !== 'none' && chips.standardCents ? chips.standardCents : s.defaultBuyInCents;
  if (buyIn !== undefined) rows.push({ label: 'Usual buy-in', value: money(buyIn), tone: 'gold' });
  rows.push({
    label: 'Chips',
    value: chips.kind === 'stack' ? `${chips.name} · ${colours(chips.colours)}` : chips.kind === 'custom' ? `Custom · ${colours(chips.colours)}` : 'Not tracked',
  });
  if (p.payments && p.moneyMode === 'bank') rows.push({ label: 'Accepting', value: p.payments.map(paidByLabel).join(', ') });
  return { title, line, rows };
}

/** "Standard $20.00", or nothing for a stack with no standard pile. */
function standardLine(chips: PokerChip[], currency: string): string | null {
  const cents = standardStackCents(chips);
  return cents ? `Standard ${formatMoney(cents, currency)}` : null;
}

/** What a member can be paid with, for the bank list: "Venmo and Zelle". Nothing when you can't see any. */
export function accountsLine(a: PaymentAccounts | undefined): string | null {
  return [a?.venmo ? 'Venmo' : null, a?.zelle ? 'Zelle' : null].filter(Boolean).join(' and ') || null;
}

/** Starting-session error codes, in words. */
export function startErrorText(code: string): string {
  switch (code) {
    case 'already_in_live_session':
      return "You're already playing in a live session. Cash out there first, or pick Just hosting.";
    case 'not_allowed':
      return 'In this group, only the owner and admins can start sessions.';
    case 'invalid_user':
      return 'The bank has left the group. Pick someone else.';
    case 'offensive_words':
      return OFFENSIVE_TEXT;
    default:
      return 'Check your connection and try again.';
  }
}

/** Pick the game (only games played live; flips are logged from the group page), then a preset or none, then start.
 * With a `plan` (New game's Later, or changing a night) the same page saves a game night instead. */
export function NewSessionScreen() {
  // `game` comes from the New game page.
  const { id, game: gameParam, plan: planText } = useLocalSearchParams<{ id: string; game?: string; plan?: string }>();
  const plan = readPlan(planText);
  const nightId = plan?.nightId;
  const state = useAsync(async () => {
    const [group, members, myPresets, myStacks, groupPresets, groupStacks, last] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
      listMyPresets(),
      listChipStacks(),
      listGroupPresets(id),
      listGroupChipStacks(id),
      // Only fills in a choice, so the screen works without it.
      getLastSetup(id).catch(() => null),
    ]);
    // Only a line under each name, so the screen works without it.
    const accounts = await listPaymentAccounts(members.map((m) => m.userId)).catch((): Record<string, PaymentAccounts> => ({}));
    return { accounts, last, group, members, myPresets, myStacks, groupPresets, groupStacks };
  }, [id]);
  const { profile } = useAuth();
  // The lists open on the group's presets and chips; the Group / Mine switch on each heading swaps one.
  const [presetSource, setPresetSource] = useState<ListSource>('group');
  const [chipSource, setChipSource] = useState<ListSource>('group');
  const games = liveGames();
  const [game, setGame] = useState<GameKind>(games.find((g) => g.key === gameParam)?.key ?? games[0].key);
  const [presetId, setPresetId] = useState<string>(NO_PRESET);
  // Bank unless a preset says otherwise; picking a preset sets it, and it can still be changed.
  const [moneyMode, setMoneyMode] = useState<MoneyMode>('bank');
  // Which chips to play with: a saved stack's id, a custom stack, or none.
  const [chipChoice, setChipChoice] = useState<string>(NO_CHIPS);
  // A stack built on this screen (Build a custom stack), and the name to save it under, if any.
  const [customRows, setCustomRows] = useState<ChipFormRow[]>([]);
  const [customName, setCustomName] = useState('');
  const [chipProblem, setChipProblem] = useState<{ index: number | null; text: string } | null>(null);
  // What the bank accepts (poker with a bank), once you've changed it.
  const [picked, setPicked] = useState<readonly PaidBy[] | null>(null);
  // Who holds the bank: you unless you pick someone else.
  const [bankId, setBankId] = useState<string | null>(null);
  const [pickingBank, setPickingBank] = useState(false);
  const [seat, setSeat] = useState<HostSeat>('playing');
  const [busy, setBusy] = useState(false);
  // Coming back from Game Presets or Chip Denominations picks up what you made there.
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focused.current) void state.reload();
      focused.current = true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  const { group, members, last, accounts } = state.data;
  const bank = members.find((m) => m.userId === bankId && m.userId !== profile?.id) ?? null;
  // Starts from what the group accepted last time, but never with credit on.
  const lastPoker = last?.gameKind === 'poker_cash' && last.moneyMode === 'bank' ? (last.settings as PokerSettings) : {};
  const payments = picked ?? acceptedPayments(withoutCredit(lastPoker));
  const presets: GamePreset[] = presetSource === 'group' ? state.data.groupPresets : state.data.myPresets;
  const stacks: ChipStack[] = chipSource === 'group' ? state.data.groupStacks : state.data.myStacks;
  const canAddToGroup = canAddGroupItems(group, members.find((m) => m.userId === profile?.id)?.role);
  const gamePresets = presets.filter((p) => p.game_kind === game);
  const chosen: GamePreset | undefined = gamePresets.find((p) => p.id === presetId);
  const presetChips = chipsOf(chosen?.settings as PokerSettings | undefined);
  const chipOptions = [...stacks.map((s) => s.id), CUSTOM_CHIPS, NO_CHIPS];
  const chipValue = chipOptions.includes(chipChoice) ? chipChoice : NO_CHIPS;
  const stack = stacks.find((s) => s.id === chipValue);
  const chipName = (c: string) =>
    c === CUSTOM_CHIPS ? 'Build a custom stack' : c === NO_CHIPS ? "Don't track chips" : (stacks.find((s) => s.id === c)?.name ?? '');

  /** The custom stack's chips, or null after showing what's wrong with it. */
  function customChips(): PokerChip[] | null {
    if (customRows.length === 0) {
      setChipProblem({ index: null, text: 'Add at least one chip colour.' });
      return null;
    }
    const r = chipsFromRows(customRows);
    if (!r.ok) {
      setChipProblem({
        index: r.index,
        text: r.error === 'chip_value' ? 'Give this chip a value above zero.' : 'Use a whole number of chips (up to 10,000).',
      });
      return null;
    }
    if (customName.trim().length > 40) {
      setChipProblem({ index: null, text: 'Keep the stack name to 40 characters.' });
      return null;
    }
    setChipProblem(null);
    return r.chips;
  }

  /**
   * The settings to send: none (the preset's are used as they are) unless chips or payments are picked.
   * Presets made before chips moved out of them may still carry chips; those are left off.
   */
  function sessionSettings(custom: PokerChip[] | null): PokerSettings | undefined {
    const base = { ...((chosen?.settings as PokerSettings | undefined) ?? {}) };
    delete base.chips;
    delete base.payments;
    const chipped = custom ? withChips(base, custom) : stack ? withChips(base, stack.chips) : base;
    // The usual cash and app isn't sent.
    if (moneyMode === 'bank' && payments.join() !== DEFAULT_PAYMENTS.join()) return { ...chipped, payments: [...payments] };
    return custom || stack || presetChips.length > 0 ? chipped : undefined;
  }

  async function start() {
    const poker = game === 'poker_cash';
    const custom = poker && chipValue === CUSTOM_CHIPS ? customChips() : null;
    if (poker && chipValue === CUSTOM_CHIPS && !custom) return;
    setBusy(true);
    try {
      // A named custom stack is saved to your chip stacks too.
      if (custom && customName.trim()) await saveChipStack(null, customName.trim(), custom);
      const settings = poker ? sessionSettings(custom) : undefined;
      if (plan) {
        const setup = { gameKind: game, presetId: chosen?.id ?? null, moneyMode, settings: (settings ?? {}) as Json };
        await (nightId ? saveNight(nightId, plan, setup) : schedule(group.id, plan, setup, seat === 'playing'));
        return;
      }
      const session = await startSession(group.id, {
        gameKind: game,
        presetId: chosen?.id,
        moneyMode,
        ...(settings ? { settings: settings as Json } : {}),
        ...(seat === 'hosting' ? { playing: false } : {}),
        ...(poker && moneyMode === 'bank' && bank ? { bankUserId: bank.userId } : {}),
      });
      router.replace(`/session/${session.id}`);
    } catch (e) {
      Alert.alert(plan ? "Couldn't save the chip stack" : "Couldn't start a session", startErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  const poker = game === 'poker_cash';
  const gameLabel = games.find((g) => g.key === game)?.label ?? game;
  const customCents = chipValue === CUSTOM_CHIPS ? standardStackFromRows(customRows) : undefined;
  const preview = startPreview({
    gameLabel,
    poker,
    preset: chosen ?? null,
    presetSource,
    moneyMode,
    chips:
      chipValue === CUSTOM_CHIPS
        ? { kind: 'custom', colours: customRows.length, standardCents: customCents }
        : stack
          ? { kind: 'stack', name: stack.name, colours: stack.chips.length, standardCents: standardStackCents(stack.chips) }
          : { kind: 'none' },
    currency: group.currency,
    playing: seat === 'playing',
    payments,
  });
  const badge = (m: string) => <Badge title={m === 'bank' ? 'Bank' : 'Settle up'} tone={m === 'bank' ? 'gold' : 'muted'} />;

  return (
    <Screen scroll footer={<Button title={nightId ? 'Save changes' : plan ? 'Schedule game' : 'Start session'} onPress={start} busy={busy} />}>
      {plan ? (
        <Stack.Screen
          options={{ title: 'Game setup', ...(nightId ? { headerLeft: () => <HeaderTextButton title="Cancel" onPress={() => router.back()} /> } : {}) }}
        />
      ) : null}
      <Card>
        {plan ? <Text style={styles.when}>{[nightDate(plan.startsAt.toISOString()), nightTime(plan.startsAt.toISOString()), plan.place.trim()].filter(Boolean).join(' · ')}</Text> : null}
        <View style={styles.titleLine}>
          <Text style={styles.title}>{preview.title}</Text>
          {badge(moneyMode)}
        </View>
        <Text style={styles.detail}>{preview.line}</Text>
        {preview.rows.length > 0 ? <ScoreBoard rows={preview.rows} /> : null}
      </Card>
      {/* Changing a night leaves everyone's answers alone, yours too. */}
      {nightId ? null : (
        <>
          <SectionTitle>Are you playing?</SectionTitle>
          <SegmentedTabs<HostSeat> label="Are you playing?" tabs={HOST_SEATS} value={seat} onChange={setSeat} format={hostSeatLabel} />
        </>
      )}
      {games.length > 1 ? (
        <>
          <SectionTitle>Game</SectionTitle>
          <SegmentedTabs
            label="Game"
            tabs={games.map((g) => g.key)}
            value={game}
            onChange={(g) => {
              setGame(g);
              setPresetId(NO_PRESET);
            }}
            format={(k) => games.find((g) => g.key === k)?.label ?? k}
          />
        </>
      ) : null}
      {poker || gamePresets.length > 0 ? (
        <>
          <View style={styles.sectionLine}>
            <SectionTitle>Preset</SectionTitle>
            <SourceSwitch
              label="Presets from"
              value={presetSource}
              onChange={(src) => {
                setPresetSource(src);
                setPresetId(NO_PRESET);
                setMoneyMode('bank');
              }}
            />
          </View>
          {gamePresets.length > 0 ? (
            <PickList
              label="Preset"
              options={[
                ...gamePresets.map((p) => ({
                  value: p.id,
                  title: p.name,
                  detail: poker ? describePokerSettings(p.settings as PokerSettings, group.currency) : null,
                  right: badge(p.money_mode),
                })),
                { value: NO_PRESET, title: 'No preset' },
              ]}
              value={chosen ? chosen.id : NO_PRESET}
              onChange={(pid) => {
                setPresetId(pid);
                const preset = gamePresets.find((p) => p.id === pid);
                setMoneyMode(preset ? (preset.money_mode as MoneyMode) : 'bank');
              }}
            />
          ) : presetSource === 'mine' ? (
            <PickListAdd title="Make a preset" onPress={() => router.push('/presets')} />
          ) : (
            <>
              <Text style={styles.detail}>This group has no presets yet.</Text>
              {canAddToGroup ? <PickListAdd title="Add one for the group" onPress={() => router.push(`/group/${group.id}/preset`)} /> : null}
            </>
          )}
          {presetSource === 'mine' && gamePresets.length > 0 ? <Text style={styles.detail}>Your own presets. Only you see these.</Text> : null}
        </>
      ) : null}
      {poker ? (
        <>
          <View style={styles.sectionLine}>
            <SectionTitle>Chips</SectionTitle>
            <SourceSwitch label="Chip stacks from" value={chipSource} onChange={setChipSource} />
          </View>
          <PickList
            label="Chips"
            options={[
              ...stacks.map((st) => ({
                value: st.id,
                title: st.name,
                detail: standardLine(st.chips, group.currency),
                extra: <ChipStackView chips={st.chips} small />,
              })),
              { value: CUSTOM_CHIPS, title: 'Build a custom stack' },
              { value: NO_CHIPS, title: "Don't track chips" },
            ]}
            value={chipValue}
            onChange={setChipChoice}
          />
          {stacks.length === 0 && chipValue !== CUSTOM_CHIPS ? (
            chipSource === 'mine' ? (
              <PickListAdd title="Save a chip stack" onPress={() => router.push('/chip-tool')} />
            ) : canAddToGroup ? (
              <PickListAdd title="Add a chip stack for the group" onPress={() => router.push(`/group/${group.id}/stack`)} />
            ) : null
          ) : null}
          {chipValue === CUSTOM_CHIPS ? (
            <>
              <ChipRowsEditor
                rows={customRows}
                onChange={setCustomRows}
                errorFor={(i) => (chipProblem?.index === i ? chipProblem.text : null)}
                formatTotal={(c) => formatMoney(c, group.currency)}
              />
              <FormGroup>
                <TextField
                  variant="row"
                  label="Save as (optional)"
                  value={customName}
                  onChangeText={setCustomName}
                  placeholder="Optional name"
                />
              </FormGroup>
              {chipProblem && chipProblem.index === null ? <Text style={styles.error}>{chipProblem.text}</Text> : null}
            </>
          ) : null}
        </>
      ) : null}
      <SectionTitle>Money</SectionTitle>
      <SegmentedTabs<MoneyMode> label="Money" tabs={MONEY_MODES as readonly MoneyMode[]} value={moneyMode} onChange={setMoneyMode} format={(m) => (m === 'bank' ? 'Bank' : 'Settle up')} />
      {/* A game planned for later starts with its host as the bank, who can change it then. */}
      {poker && moneyMode === 'bank' && !plan && members.length > 1 ? (
        <>
          <SectionTitle>{"Who's the bank?"}</SectionTitle>
          <PickList
            label="Who's the bank?"
            options={[
              { value: 'me', title: 'You', detail: ['Host', accountsLine(profile ? accounts[profile.id] : undefined)].filter(Boolean).join(' · ') },
              ...members
                .filter((m: GroupMember) => m.userId !== profile?.id && (pickingBank || m.userId === bank?.userId))
                .map((m) => ({ value: m.userId, title: m.displayName, detail: accountsLine(accounts[m.userId]) })),
            ]}
            value={bank?.userId ?? 'me'}
            onChange={(v) => setBankId(v === 'me' ? null : v)}
          />
          {pickingBank ? null : <PickListAdd title="Someone else" onPress={() => setPickingBank(true)} />}
          <Text style={styles.detail}>Buy-ins go to the bank, and the bank pays people out. You still run the game.</Text>
        </>
      ) : null}
      {poker && moneyMode === 'bank' ? (
        <>
          <SectionTitle>What you accept</SectionTitle>
          <PaymentPicker value={payments} onChange={setPicked} />
        </>
      ) : null}
    </Screen>
  );
}

/** The small Group / Mine switch on the Preset and Chips headings. */
export function SourceSwitch({ label, value, onChange }: { label: string; value: ListSource; onChange(value: ListSource): void }) {
  return (
    <View style={styles.switch} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {LIST_SOURCES.map((src) => {
        const on = src === value;
        const title = src === 'group' ? 'Group' : 'Mine';
        return (
          <Pressable
            key={src}
            accessibilityRole="radio"
            accessibilityLabel={`${label}: ${title}`}
            accessibilityState={{ selected: on, checked: on }}
            onPress={() => onChange(src)}
            hitSlop={4}
            style={[styles.switchItem, on && styles.switchOn]}
          >
            <Text style={[styles.switchText, on && styles.switchTextOn]}>{title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  switch: { flexDirection: 'row', padding: 2, gap: 2, borderRadius: radius.sm + 2, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  switchItem: { paddingVertical: 4, paddingHorizontal: 11, borderRadius: radius.sm },
  switchOn: { backgroundColor: colors.accent },
  switchText: { color: colors.muted, fontSize: 12.5, fontWeight: '700' },
  switchTextOn: { color: colors.background },
  when: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  titleLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', flexShrink: 1 },
  detail: { color: colors.muted, fontSize: 14 },
  sectionLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 14 },
});
