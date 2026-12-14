import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

/**
 * Sharing a graph is always a picture, never a link: the view is turned into a PNG on the
 * phone, then saved to Photos or handed to the iPhone share sheet.
 */
export async function captureImage(view: RefObject<ComponentRef<typeof View> | null>): Promise<string> {
  if (!view.current) throw new Error('nothing_to_capture');
  return captureRef(view, { format: 'png', result: 'tmpfile', fileName: 'basement-bankrolls-graph' });
}

/** Saves a picture to Photos. Only asks for "add photos" permission, never to read them. */
export async function saveToPhotos(uri: string): Promise<'saved' | 'denied'> {
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) return 'denied';
  await MediaLibrary.saveToLibraryAsync(uri);
  return 'saved';
}

/** Opens the share sheet (Messages, WhatsApp, AirDrop...) with just the picture. */
export async function sendImage(uri: string): Promise<void> {
  await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Send graph' });
}
