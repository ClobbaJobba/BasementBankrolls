import { router } from 'expo-router';
import { Alert } from 'react-native';

import { answerGameNight, scheduleGame, updateGameNight, type NightInput } from '../../api/nights';
import { toApiError } from '../../api/rpc';
import type { NightPlan } from './plan';
import { nightErrorText } from './nightText';

type Setup = Pick<NightInput, 'gameKind' | 'settings' | 'presetId' | 'moneyMode'>;

/** False, after saying so, when the time has already gone by. */
export function planIsAhead(plan: NightPlan): boolean {
  if (plan.startsAt.getTime() > Date.now()) return true;
  Alert.alert('Check the time', nightErrorText('night_in_past'));
  return false;
}

/** Schedules the game and opens its page. Just hosting answers Out for you, so you don't take a seat. */
export async function schedule(groupId: string, plan: NightPlan, setup: Setup, playing: boolean): Promise<void> {
  if (!planIsAhead(plan)) return;
  try {
    const id = await scheduleGame(groupId, { ...setup, ...plan });
    // The game is made either way; the page it opens shows your answer, and you can change it there.
    if (!playing) await answerGameNight(id, 'out').catch(() => undefined);
    router.replace(`/night/${id}`);
  } catch (e) {
    Alert.alert("Couldn't schedule the game", nightErrorText(toApiError(e).code));
  }
}

/** Saves a changed night and goes back to its page. */
export async function saveNight(nightId: string, plan: NightPlan, setup: Setup): Promise<void> {
  if (!planIsAhead(plan)) return;
  try {
    await updateGameNight(nightId, { ...setup, ...plan });
    router.dismissTo(`/night/${nightId}`);
  } catch (e) {
    Alert.alert("Couldn't save the changes", nightErrorText(toApiError(e).code));
  }
}
