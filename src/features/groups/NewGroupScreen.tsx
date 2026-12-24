import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { pickAvatar, setGroupPicture } from '../../api/avatars';
import { cleanInviteCode, createGroup, requestToJoin, setGroupDescription, setGroupRules, updateGroupSettings, type JoinResult } from '../../api/groups';
import { groupFromCode } from '../../api/groupPage';
import { toApiError } from '../../api/rpc';
import type { SessionStarters } from '../../api/types';
import { COMMON_CURRENCIES, DEFAULT_CURRENCY } from '../../lib/currencies';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { ChoiceRow } from '../../ui/ChoiceRow';
import { FormGroup } from '../../ui/FormGroup';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { Screen } from '../../ui/Screen';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import { GroupHead, HeroCard } from './GroupHead';
import { BankNoteField, GroupRules, HouseRulesField } from './GroupRules';
import { groupErrorText } from './messages';

type Mode = 'create' | 'join';
type Photo = NonNullable<Awaited<ReturnType<typeof pickAvatar>>>;

const MODES: readonly Mode[] = ['create', 'join'];
const STARTERS: readonly SessionStarters[] = ['members', 'admins'];
const startersLabel = (s: SessionStarters) => (s === 'members' ? 'Any member' : 'Owner and admins');
const CODE_LENGTH = 6;

/** Letters and digits only, upper case, at most 6: what the code boxes show as you type. */
export function typedCode(text: string): string {
  return text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);
}

/**
 * Add a group (route /group/new, the gold + on Groups): Create and Join tabs. Create has a live preview of the group's
 * card, then name, description, currency, the rules for its bio and who can start sessions. Join has six boxes for the invite code, then a
 * Request sent card with the group's rules. A join link opens Join with the code filled in.
 */
export function NewGroupScreen() {
  const { code: linkCode, tab } = useLocalSearchParams<{ code?: string; tab?: string }>();
  const [mode, setMode] = useState<Mode>(linkCode || tab === 'join' ? 'join' : 'create');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [houseRules, setHouseRules] = useState('');
  const [bankNote, setBankNote] = useState('');
  const [currency, setCurrency] = useState<string>(DEFAULT_CURRENCY);
  const [starters, setStarters] = useState<SessionStarters>('members');
  const [photo, setPhoto] = useState<Photo | null>(null);

  const [code, setCode] = useState(() => typedCode(linkCode ?? ''));
  const [sent, setSent] = useState<JoinResult | null>(null);

  // A whole code shows whose group it is before you ask. Best effort: Join says what's wrong with a bad one.
  const whole = mode === 'join' && !sent ? cleanInviteCode(code) : null;
  const found = useAsync(async () => (whole ? await groupFromCode(whole).catch(() => null) : null), [whole]);
  const preview = whole ? found.data : null;

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const trimmed = name.trim();

  async function create() {
    if (!trimmed) {
      setError(groupErrorText('invalid_group_name'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const group = await createGroup(trimmed, currency);
      // The extras are best effort: the group exists either way, and they can be changed in Group settings.
      const extras: Promise<unknown>[] = [];
      if (description.trim()) extras.push(setGroupDescription(group.id, description.trim()));
      if (houseRules.trim() || bankNote.trim()) {
        extras.push(setGroupRules(group.id, { houseRules: houseRules.trim(), bankDifferenceNote: bankNote.trim() }));
      }
      if (starters !== 'members') {
        extras.push(updateGroupSettings(group.id, { name: trimmed, currency, sessionStarters: starters }));
      }
      if (photo) extras.push(setGroupPicture(group.id, photo, null));
      await Promise.allSettled(extras);
      router.replace(`/group/${group.id}`);
    } catch (e) {
      setError(groupErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  async function join() {
    const clean = cleanInviteCode(code);
    if (!clean) return;
    setBusy(true);
    setError(null);
    try {
      const r = await requestToJoin(clean);
      if (r.status === 'member') router.replace(`/group/${r.groupId}`);
      else setSent(r);
    } catch (e) {
      setError(groupErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  async function choosePicture() {
    const picked = await pickAvatar();
    if (picked) setPhoto(picked);
  }

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
  }

  const joining = mode === 'join';
  const go = joining ? (
    <HeaderTextButton title="Join" bold busy={busy} disabled={code.length < CODE_LENGTH || sent !== null} onPress={() => void join()} />
  ) : (
    <HeaderTextButton title="Create" bold busy={busy} disabled={!trimmed} onPress={() => void create()} />
  );

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          title: 'Add a group',
          headerLeft: () => <HeaderTextButton title="Cancel" onPress={() => router.back()} />,
          headerRight: () => go,
        }}
      />
      <SegmentedTabs<Mode>
        label="Create or join"
        tabs={MODES}
        value={mode}
        onChange={switchMode}
        format={(m) => (m === 'create' ? 'Create' : 'Join')}
      />

      {!joining ? (
        <>
          <View style={styles.card}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={photo ? 'Change picture' : 'Add a picture'}
              onPress={() => void choosePicture()}
              hitSlop={6}
            >
              {photo ? (
                <View style={styles.ring}>
                  <Image source={{ uri: photo.uri }} style={styles.picture} contentFit="cover" />
                </View>
              ) : trimmed ? (
                <View style={styles.ring}>
                  <Avatar name={trimmed} size={60} />
                </View>
              ) : (
                <View style={styles.addPicture}>
                  <Text style={styles.plus}>+</Text>
                </View>
              )}
            </Pressable>
            <View style={styles.flex}>
              <Text style={[styles.name, !trimmed && styles.placeholder]} numberOfLines={1}>
                {trimmed || 'Your group'}
              </Text>
              <Text style={styles.detail}>{`Just you · ${currency}`}</Text>
              {description.trim() ? <Text style={styles.description}>{description.trim()}</Text> : null}
            </View>
          </View>

          <FormGroup>
            <TextField
              variant="row"
              label="Name"
              value={name}
              onChangeText={(t) => {
                setName(t);
                setError(null);
              }}
              placeholder="Friday Night Crew"
              maxLength={60}
            />
            <TextField
              variant="row"
              label="Description"
              value={description}
              onChangeText={setDescription}
              placeholder="Optional"
              maxLength={280}
            />
            <ChoiceRow label="Currency" options={COMMON_CURRENCIES} value={currency as (typeof COMMON_CURRENCIES)[number]} onChange={setCurrency} />
          </FormGroup>

          <SectionTitle>Rules for the bio</SectionTitle>
          <FormGroup>
            <HouseRulesField value={houseRules} onChange={setHouseRules} />
            <BankNoteField value={bankNote} onChange={setBankNote} />
          </FormGroup>
          <Text style={styles.note}>Everyone in the group sees these, and so does anyone who asks to join.</Text>

          <SectionTitle>Who can start sessions</SectionTitle>
          <SegmentedTabs<SessionStarters>
            label="Who can start sessions"
            tabs={STARTERS}
            value={starters}
            onChange={setStarters}
            format={startersLabel}
          />
        </>
      ) : sent ? (
        <View style={[styles.card, styles.center]}>
          <Text style={styles.emoji}>⏳</Text>
          <Text style={styles.sentTitle}>Request sent</Text>
          <Text style={styles.detail}>{sent.groupName}</Text>
          <Badge title="Waiting for an admin" />
          <GroupRules houseRules={sent.houseRules} bankDifferenceNote={sent.bankDifferenceNote} />
        </View>
      ) : (
        <View style={[styles.card, styles.center]}>
          <Text style={styles.label}>Invite code</Text>
          {linkCode ? <Text style={styles.detail}>From your link. Tap Join to ask to join.</Text> : null}
          <View style={styles.boxes}>
            {Array.from({ length: CODE_LENGTH }, (_, i) => (
              <View key={i} style={[styles.box, i === code.length && styles.boxOn]}>
                <Text style={styles.boxText}>{code[i] ?? ''}</Text>
              </View>
            ))}
            <TextInput
              accessibilityLabel="Invite code"
              value={code}
              onChangeText={(t) => {
                setCode(typedCode(t));
                setError(null);
              }}
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus={!linkCode}
              maxLength={CODE_LENGTH + 2}
              returnKeyType="join"
              onSubmitEditing={() => void join()}
              caretHidden
              style={styles.hiddenInput}
            />
          </View>
        </View>
      )}
      {preview ? (
        <>
          <HeroCard>
            <GroupHead
              name={preview.name}
              avatar={preview.avatar}
              detail={`${preview.visibility === 'public' ? 'Public group' : '🔒 Private group'}${preview.host ? ` · hosted by ${preview.host}` : ''}`}
            />
            {preview.description ? <Text style={styles.description}>{preview.description}</Text> : null}
            <Button
              title={preview.isMember ? 'Open group' : preview.asked ? 'Asked to join' : 'Ask to join'}
              disabled={preview.asked && !preview.isMember}
              busy={busy}
              onPress={() => void join()}
            />
          </HeroCard>
          {preview.visibility === 'public' || preview.isMember ? null : (
            <View style={[styles.card, styles.center]}>
              <Text style={styles.emoji}>🔒</Text>
              <Text style={styles.sentTitle}>Members only</Text>
              <Text style={[styles.detail, styles.centered]}>Nights, photos, comments, seasons and the leaderboard are only for people in this group.</Text>
            </View>
          )}
        </>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  centered: { textAlign: 'center' },
  center: { flexDirection: 'column', gap: space.sm + 2 },
  flex: { flex: 1, minWidth: 0 },
  ring: { borderWidth: 2, borderColor: colors.accent, borderRadius: 999, padding: 1 },
  picture: { width: 60, height: 60, borderRadius: 30 },
  addPicture: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plus: { color: colors.accent, fontSize: 26, fontWeight: '700' },
  name: { color: colors.text, fontSize: 21, fontWeight: '800' },
  placeholder: { color: colors.muted },
  detail: { color: colors.muted, fontSize: 14, marginTop: 2 },
  description: { color: colors.text, fontSize: 14, marginTop: 6 },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  boxes: { flexDirection: 'row', gap: 7, alignSelf: 'stretch' },
  box: {
    flex: 1,
    height: 58,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { borderColor: colors.accent },
  boxText: { color: colors.accent, fontSize: 28, fontWeight: '800' },
  hiddenInput: { ...StyleSheet.absoluteFill, opacity: 0.02, color: 'transparent' },
  emoji: { fontSize: 42 },
  sentTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  error: { color: colors.danger, fontSize: 14 },
});
