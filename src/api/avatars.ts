import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';

import { supabase } from '../lib/supabase';
import { addKnownErrors, ApiError, unwrap } from './rpc';

addKnownErrors(['invalid_photo']);

const BUCKET = 'avatars';

/**
 * The address of a profile picture. profiles.avatar_url holds the file's path in the public
 * 'avatars' bucket (or a full https address, which is used as is).
 */
export function avatarUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Lets you pick a square picture from your library. Returns its file address, or null if you cancel. */
export async function pickAvatar(): Promise<{ uri: string; contentType: 'image/png' | 'image/jpeg' } | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.5 });
  if (picked.canceled || !picked.assets[0]) return null;
  const asset = picked.assets[0];
  return { uri: asset.uri, contentType: asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg' };
}

/** Uploads a new profile picture, makes it yours, and removes the old file. Returns the new path. */
export async function setAvatar(
  userId: string,
  photo: { uri: string; contentType: 'image/png' | 'image/jpeg' },
  oldPath: string | null,
): Promise<string> {
  const path = `${userId}/${Crypto.randomUUID()}.${photo.contentType === 'image/png' ? 'png' : 'jpg'}`;
  const body = await (await fetch(photo.uri)).arrayBuffer();
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: photo.contentType });
  if (error) throw new ApiError('upload_failed', error.message);
  unwrap(await supabase.rpc('set_avatar', { p_path: path }));
  if (oldPath && !oldPath.startsWith('http')) await supabase.storage.from(BUCKET).remove([oldPath]);
  return path;
}

/** Removes your profile picture. */
export async function removeAvatar(oldPath: string | null): Promise<void> {
  unwrap(await supabase.rpc('set_avatar', { p_path: null }));
  if (oldPath && !oldPath.startsWith('http')) await supabase.storage.from(BUCKET).remove([oldPath]);
}
