/**
 * Phone notifications: asking for permission, and telling the database which phone to send to.
 * The database decides what gets sent (supabase/migrations/..._notifications.sql).
 */
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';

import { removePushToken, savePushToken } from '../api/push';

/**
 * - unavailable: this copy of the app can't get any (Expo Go, or a build from before `eas init`)
 * - ask: the person hasn't been asked yet
 * - off: they said no, which only iPhone Settings can change
 */
export type PushStatus = 'unavailable' | 'ask' | 'on' | 'off';

/** Expo's id for this app, written into app.json by `eas init`. */
function projectId(): string | undefined {
  return (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
}

function statusOf(p: Notifications.NotificationPermissionsStatus): PushStatus {
  if (p.granted) return 'on';
  return p.canAskAgain ? 'ask' : 'off';
}

export async function getPushStatus(): Promise<PushStatus> {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient || !projectId()) return 'unavailable';
  return statusOf(await Notifications.getPermissionsAsync());
}

let savedToken: string | null = null;

/** Saves this phone for whoever is signed in, if notifications are allowed. Quietly does nothing if it can't: it runs again next time the app opens. */
export async function registerPush(): Promise<void> {
  try {
    if (savedToken || (await getPushStatus()) !== 'on') return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
    await savePushToken(token, Intl.DateTimeFormat().resolvedOptions().timeZone);
    savedToken = token;
  } catch {
    // No signal, most likely.
  }
}

/** Shows iOS's question, and saves this phone if the answer is yes. */
export async function askForPush(): Promise<PushStatus> {
  const status = statusOf(await Notifications.requestPermissionsAsync());
  if (status === 'on') void registerPush();
  return status;
}

/** Before signing out: stops this account's notifications on this phone. Never holds up signing out for long. */
export async function forgetPush(): Promise<void> {
  const token = savedToken;
  savedToken = null;
  if (!token) return;
  await Promise.race([removePushToken(token).catch(() => undefined), new Promise<void>((done) => setTimeout(done, 3000))]);
}

/** The screen a notification opens, or null if it isn't one of the app's pages. */
export function pushUrl(n: Notifications.Notification | undefined): string | null {
  const url = n?.request.content.data?.url;
  return typeof url === 'string' && /^\/(group|night|session|requests)(\/|$)/.test(url) ? url : null;
}
