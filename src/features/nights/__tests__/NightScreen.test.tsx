import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';

import type { GameNight, NightPerson } from '../../../api/nights';
import { NightScreen } from '../NightScreen';
import { gameNight } from '../testNight';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p), replace: (p: string) => mockReplace(p), back: () => mockBack() },
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({ id: 'n1' }),
  Stack: { Screen: ({ options }: { options: { headerRight?: () => unknown } }) => options.headerRight?.() ?? null },
}));
jest.mock('../../../lib/supabase', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: () => Promise.resolve() } };
});
jest.mock('../../../api/groups', () => ({ getGroup: () => Promise.resolve({ id: 'g1', avatar_url: null, invite_token: 'ABC' }) }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
let mockNight: GameNight | null = null;
let mockPeople: NightPerson[] = [];
const mockCancel = jest.fn((_id: string) => Promise.resolve());
const mockStart = jest.fn((_id: string) => Promise.resolve({ id: 's1' }));
jest.mock('../../../api/nights', () => ({
  getGameNight: () => Promise.resolve(mockNight),
  listNightPeople: () => Promise.resolve(mockPeople),
  cancelGameNight: (id: string) => mockCancel(id),
  startGameNight: (id: string) => mockStart(id),
}));

const person = (name: string, p: Partial<NightPerson>): NightPerson => ({ userId: name, username: name, displayName: name, avatarUrl: null, answer: null, place: null, seated: false, ...p });

beforeEach(() => {
  jest.clearAllMocks();
  mockPeople = [person('Sam', { answer: 'in', place: 1, seated: true }), person('Mo', { answer: 'in', place: 3 }), person('Ethan', {})];
});

test('a player on the waitlist sees their place, and no address or host tools', async () => {
  mockNight = gameNight({ seats: 2, inCount: 3, myAnswer: 'in', myPlace: 3 });
  await render(<NightScreen />);
  expect(await screen.findByText('Fri Jan 1 · 8:00 PM')).toBeTruthy();
  expect(screen.getByText('2 of 2 in')).toBeTruthy();
  expect(screen.getByText("Shows once you're in")).toBeTruthy();
  expect(screen.getByText('Waitlist, number 1. You move up when someone drops out.')).toBeTruthy();
  expect(screen.getByText('Waitlist 1')).toBeTruthy();
  expect(screen.getByText('No answer')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Start the game' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Game options' })).toBeNull();
});

test('the host sees the address, and starting early asks first', async () => {
  mockNight = gameNight({ hostId: 'me', canManage: true, address: '12 Elm St', inCount: 5 });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<NightScreen />);
  expect(await screen.findByText('12 Elm St')).toBeTruthy();
  expect(screen.getByText('5 in')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Start the game' }));
  expect(mockStart).not.toHaveBeenCalled();
  const start = (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((b) => b.text === 'Start now');
  await act(async () => start?.onPress?.());
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/session/s1'));
  alert.mockRestore();
});

test('the host can change it or call it off; an admin only calls it off', async () => {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockNight = gameNight({ hostId: 'me', canManage: true });
  const host = await render(<NightScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Game options' }));
  expect(sheet.mock.calls[0][0].options).toEqual(['Change this game', 'Call it off', 'Cancel']);
  sheet.mock.calls[0][1](0);
  expect(mockPush).toHaveBeenCalledWith('/night/n1/edit');
  await host.unmount();

  mockNight = gameNight({ canManage: true });
  await render(<NightScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Game options' }));
  expect(sheet.mock.calls[1][0].options).toEqual(['Call it off', 'Cancel']);
  sheet.mock.calls[1][1](0);
  const off = (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((b) => b.text === 'Call it off');
  await act(async () => off?.onPress?.());
  expect(mockCancel).toHaveBeenCalledWith('n1');
  expect(mockBack).toHaveBeenCalled();
  sheet.mockRestore();
  alert.mockRestore();
});

test('once it starts the page leads to the session', async () => {
  mockNight = gameNight({ status: 'started', sessionId: 's4', canManage: true });
  await render(<NightScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Open the session' }));
  expect(mockPush).toHaveBeenCalledWith('/session/s4');
  expect(screen.queryByRole('radio', { name: 'In' })).toBeNull();
});

test('a night that is gone says so', async () => {
  mockNight = null;
  await render(<NightScreen />);
  expect(await screen.findByText(/isn’t here any more/)).toBeTruthy();
});
