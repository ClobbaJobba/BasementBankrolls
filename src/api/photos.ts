import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';

import { supabase } from '../lib/supabase';
import { addKnownErrors, ApiError, toApiError, unwrap } from './rpc';

addKnownErrors(['too_many_photos']);

const BUCKET = 'session-photos';
/** Each player can add this many photos to a session. */
export const MAX_PHOTOS_PER_PLAYER = 2;

export interface SessionPhoto {
  id: string;
  userId: string;
  path: string;
}

/** Photos for one session that you're allowed to see. */
export async function listSessionPhotos(sessionId: string): Promise<SessionPhoto[]> {
  const rows = unwrap(await supabase.from('session_photos').select('id, user_id, path').eq('session_id', sessionId).order('created_at'));
  return rows.map((r) => ({ id: r.id, userId: r.user_id, path: r.path }));
}

/**
 * Short-lived links to show photos. The bucket is private: the storage server only signs a
 * link if the database's rules say you may see that photo.
 */
export async function signPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 60 * 60);
  if (error) throw toApiError(error);
  return Object.fromEntries((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : [])));
}

/** A photo picked from the library that hasn't been uploaded yet. */
export interface PickedPhoto {
  uri: string;
  contentType: 'image/png' | 'image/jpeg';
}

/** Lets you pick one photo from your library. Returns null if you cancel. */
export async function pickPhoto(): Promise<PickedPhoto | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsMultipleSelection: false });
  if (picked.canceled || !picked.assets[0]) return null;
  const asset = picked.assets[0];
  return { uri: asset.uri, contentType: asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg' };
}

/** Uploads a picked photo and adds it to your log for this session. */
export async function uploadPhoto(sessionId: string, userId: string, photo: PickedPhoto): Promise<SessionPhoto> {
  const path = `${sessionId}/${userId}/${Crypto.randomUUID()}.${photo.contentType === 'image/png' ? 'png' : 'jpg'}`;
  const body = await (await fetch(photo.uri)).arrayBuffer();
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: photo.contentType });
  if (error) throw new ApiError('upload_failed', error.message);
  const row = unwrap(await supabase.rpc('add_session_photo', { p_path: path }));
  return { id: row.id, userId: row.user_id, path: row.path };
}

/**
 * Lets you pick a photo from your library and adds it to your log for this session.
 * Returns null if you cancel.
 */
export async function pickAndAddPhoto(sessionId: string, userId: string): Promise<SessionPhoto | null> {
  const picked = await pickPhoto();
  return picked ? uploadPhoto(sessionId, userId, picked) : null;
}

/** Removes a photo: yours, or any in a session you run. */
export async function removePhoto(photo: { id: string; path: string }): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET).remove([photo.path]);
  if (error) throw toApiError(error);
  unwrap(await supabase.rpc('remove_session_photo', { p_photo: photo.id }));
}

/** Best-effort removal of photo files (e.g. after deleting a session). Failures are ignored. */
export async function removePhotoFiles(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await supabase.storage.from(BUCKET).remove(paths);
  } catch {
    // The files are unreadable once their session is gone, so a leftover file is harmless.
  }
}
