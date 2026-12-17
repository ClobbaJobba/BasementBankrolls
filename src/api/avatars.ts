import * as Crypto from "expo-crypto";
import * as ImagePicker from "expo-image-picker";

import { supabase } from "../lib/supabase";
import { addKnownErrors, ApiError, unwrap } from "./rpc";

addKnownErrors(["invalid_photo"]);

const BUCKET = "avatars";
const GROUP_BUCKET = "group-pictures";

/** Where a picture lives: people's pictures in 'avatars', group pictures in 'group-pictures'. */
export type PictureBucket = typeof BUCKET | typeof GROUP_BUCKET;

type Photo = { uri: string; contentType: "image/png" | "image/jpeg" };

/**
 * The address of a picture. profiles.avatar_url and groups.avatar_url hold the file's path in
 * their public bucket (or a full https address, which is used as is).
 */
export function avatarUrl(
  path: string | null | undefined,
  bucket: PictureBucket = BUCKET,
): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

async function upload(
  bucket: PictureBucket,
  folder: string,
  photo: Photo,
): Promise<string> {
  const path = `${folder}/${Crypto.randomUUID()}.${photo.contentType === "image/png" ? "png" : "jpg"}`;
  const body = await (await fetch(photo.uri)).arrayBuffer();
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, body, { contentType: photo.contentType });
  if (error) throw new ApiError("upload_failed", error.message);
  return path;
}

async function removeFile(
  bucket: PictureBucket,
  oldPath: string | null,
): Promise<void> {
  if (oldPath && !oldPath.startsWith("http"))
    await supabase.storage.from(bucket).remove([oldPath]);
}

/** Lets you pick a square picture from your library. Returns its file address, or null if you cancel. */
export async function pickAvatar(): Promise<Photo | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.5,
  });
  if (picked.canceled || !picked.assets[0]) return null;
  const asset = picked.assets[0];
  return {
    uri: asset.uri,
    contentType: asset.mimeType === "image/png" ? "image/png" : "image/jpeg",
  };
}

/** Uploads a new profile picture, makes it yours, and removes the old file. Returns the new path. */
export async function setAvatar(
  userId: string,
  photo: Photo,
  oldPath: string | null,
): Promise<string> {
  const path = await upload(BUCKET, userId, photo);
  unwrap(await supabase.rpc("set_avatar", { p_path: path }));
  await removeFile(BUCKET, oldPath);
  return path;
}

/** Removes your profile picture. */
export async function removeAvatar(oldPath: string | null): Promise<void> {
  unwrap(await supabase.rpc("set_avatar", { p_path: null }));
  await removeFile(BUCKET, oldPath);
}

/** Uploads a new group picture (owners and admins), sets it, and removes the old file. Returns the new path. */
export async function setGroupPicture(
  groupId: string,
  photo: Photo,
  oldPath: string | null,
): Promise<string> {
  const path = await upload(GROUP_BUCKET, groupId, photo);
  unwrap(
    await supabase.rpc("set_group_picture", { p_group: groupId, p_path: path }),
  );
  await removeFile(GROUP_BUCKET, oldPath);
  return path;
}

/** Removes a group's picture (owners and admins). */
export async function removeGroupPicture(
  groupId: string,
  oldPath: string | null,
): Promise<void> {
  unwrap(
    await supabase.rpc("set_group_picture", { p_group: groupId, p_path: null }),
  );
  await removeFile(GROUP_BUCKET, oldPath);
}
