import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { listSessionPhotos, MAX_PHOTOS_PER_PLAYER, pickAndAddPhoto, signPhotoUrls } from '../../api/photos';
import { toApiError } from '../../api/rpc';
import type { SessionPlayer } from '../../api/types';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { colors, radius, space } from '../../ui/theme';
import { PhotoCarousel } from '../feed/PhotoCarousel';
import { photoOptions } from '../feed/photoActions';

/**
 * The session's photos, plus "Add a photo" for players (up to 2 each). `grid` (Your night)
 * shows them as square tiles, yours first, with a dashed Add photo tile at the end.
 */
export function SessionPhotos({
  sessionId,
  players,
  myUserId,
  isHost,
  canAdd,
  grid = false,
}: {
  sessionId: string;
  players: SessionPlayer[];
  myUserId: string | null;
  isHost: boolean;
  canAdd: boolean;
  grid?: boolean;
}) {
  const state = useAsync(async () => {
    const photos = await listSessionPhotos(sessionId);
    return { photos, urls: await signPhotoUrls(photos.map((p) => p.path)) };
  }, [sessionId]);
  const [busy, setBusy] = useState(false);

  const photos = state.data?.photos ?? [];
  const mine = photos.filter((p) => p.userId === myUserId).length;
  const nameOf = (userId: string) => players.find((p) => p.user_id === userId)?.display_name ?? null;

  async function add() {
    if (!myUserId) return;
    setBusy(true);
    try {
      if (await pickAndAddPhoto(sessionId, myUserId)) await state.reload();
    } catch (e) {
      Alert.alert(
        "Couldn't add the photo",
        toApiError(e).code === 'too_many_photos' ? `You can add up to ${MAX_PHOTOS_PER_PLAYER} photos per session.` : 'Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (grid) {
    const ordered = [...photos.filter((p) => p.userId === myUserId), ...photos.filter((p) => p.userId !== myUserId)];
    const canAddMore = canAdd && mine < MAX_PHOTOS_PER_PLAYER;
    if (ordered.length === 0 && !canAddMore) return null;
    return (
      <>
        <View style={styles.sectionLine}>
          <SectionTitle>Photos</SectionTitle>
          {mine > 0 ? <Text style={styles.count}>{`${mine} of yours`}</Text> : null}
        </View>
        <View style={styles.grid}>
          {ordered.map((p) => {
            const url = state.data?.urls[p.path];
            const who = nameOf(p.userId);
            const onLongPress = photoOptions(p, { userId: myUserId, isHost }, () => void state.reload());
            return (
              <Pressable
                key={p.id}
                onLongPress={onLongPress}
                accessibilityLabel={who ? `Photo from ${who}` : 'Photo'}
                accessibilityHint={onLongPress ? 'Long press for options' : undefined}
                style={styles.tile}
              >
                {url ? <Image source={{ uri: url }} style={styles.fill} contentFit="cover" /> : null}
              </Pressable>
            );
          })}
          {canAddMore ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Add a photo (${mine}/${MAX_PHOTOS_PER_PLAYER})`}
              onPress={add}
              disabled={busy}
              style={({ pressed }) => [styles.tile, styles.add, pressed && styles.pressed]}
            >
              {busy ? (
                <ActivityIndicator color={colors.accent} />
              ) : (
                <>
                  <Text style={styles.plus}>+</Text>
                  <Text style={styles.addText}>Add photo</Text>
                  <Text style={styles.addCount}>{`${mine}/${MAX_PHOTOS_PER_PLAYER}`}</Text>
                </>
              )}
            </Pressable>
          ) : null}
        </View>
      </>
    );
  }

  return (
    <>
      {photos.length > 0 ? <SectionTitle>Photos</SectionTitle> : null}
      <PhotoCarousel
        photos={photos.flatMap((p) => {
          const url = state.data?.urls[p.path];
          if (!url) return [];
          return [
            {
              key: p.id,
              url,
              label: nameOf(p.userId),
              onLongPress: photoOptions(p, { userId: myUserId, isHost }, () => void state.reload()),
            },
          ];
        })}
      />
      {canAdd && mine < MAX_PHOTOS_PER_PLAYER ? (
        <Button title={`Add a photo (${mine}/${MAX_PHOTOS_PER_PLAYER})`} variant="secondary" onPress={add} busy={busy} />
      ) : null}
    </>
  );
}

const TILE = 104;

const styles = StyleSheet.create({
  sectionLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { color: colors.muted, fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm + 2 },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: radius.sm + 2,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  fill: { width: '100%', height: '100%' },
  add: { borderStyle: 'dashed', borderColor: '#3A5143', backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', gap: 2 },
  plus: { color: colors.accent, fontSize: 22, fontWeight: '700' },
  addText: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  addCount: { color: colors.muted, fontSize: 11.5, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
