import { mergeErrorMessage } from '../GuestScreen';

jest.mock('expo-router', () => ({ router: {}, Stack: { Screen: () => null }, useLocalSearchParams: () => ({}) }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

test('merge errors say what to do', () => {
  expect(mergeErrorMessage('both_in_session', 'Dec 12', 'Bob', 'Dave')).toBe(
    "Bob and Dave both played Dec 12, so they can't be the same person.",
  );
  expect(mergeErrorMessage('guest_in_live_session', undefined, 'Bob', 'Dave')).toMatch(/live session/);
  expect(mergeErrorMessage('not_member', undefined, 'Bob', 'Dave')).toBe('Dave needs to join the group first.');
});
