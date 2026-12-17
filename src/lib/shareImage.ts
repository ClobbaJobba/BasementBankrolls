import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

/**
 * Sharing a graph is always a picture, never a link: the view is turned into a PNG on the
 * phone, then saved to Photos or handed to the iPhone share sheet.
 */
export async function captureImage(
  view: RefObject<ComponentRef<typeof View> | null>,
  size?: { width: number; height: number },
  fileName = 'basement-bankrolls-graph',
): Promise<string> {
  if (!view.current) throw new Error('nothing_to_capture');
  return captureRef(view, { format: 'png', result: 'tmpfile', fileName, ...size });
}

/** The shared picture: phone-screen shaped (9:16) and full HD, so Snapchat, Instagram
 *  stories and Messages show it full size instead of as a small sticker-sized image. */
export const SHARE_IMAGE = { width: 1080, height: 1920 } as const;

/** A square picture, which group chats show without cropping. */
export const SQUARE_IMAGE = { width: 1080, height: 1080 } as const;

/** Saves a picture to Photos. Only asks for "add photos" permission, never to read them. */
export async function saveToPhotos(uri: string): Promise<'saved' | 'denied'> {
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) return 'denied';
  await MediaLibrary.saveToLibraryAsync(uri);
  return 'saved';
}

/** Opens the share sheet (Messages, WhatsApp, AirDrop...) with just the picture. */
export async function sendImage(uri: string, dialogTitle = 'Send graph'): Promise<void> {
  await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle });
}
