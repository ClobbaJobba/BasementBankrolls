import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { GroupPrivacyScreen } from '../GroupPrivacyScreen';
import { SeasonsScreen } from '../SeasonsScreen';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'g1' }),
  Stack: { Screen: ({ options }: { options: { headerRight?: () => React.ReactNode } }) => options.headerRight?.() ?? null },
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
let mockRole = 'owner';
let mockVisibility = 'private';
jest.mock('../../../api/groups', () => ({ getGroup: () => Promise.resolve({ id: 'g1', ask_to_join: true }), getMyGroupRole: () => Promise.resolve(mockRole) }));
const mockVis = jest.fn(() => Promise.resolve());
const mockView = jest.fn(() => Promise.resolve());
const mockAsk = jest.fn(() => Promise.resolve());
const mockShow = jest.fn(() => Promise.resolve());
const mockSave = jest.fn(() => Promise.resolve());
let mockSeasons: unknown[] = [];
jest.mock('../../../api/groupPage', () => ({
  getGroupPage: () => Promise.resolve({ visibility: mockVisibility, memberView: 'full', onProfile: true }),
  setGroupVisibility: (...a: unknown[]) => mockVis(...(a as [])),
  setMemberView: (...a: unknown[]) => mockView(...(a as [])),
  setAskToJoin: (...a: unknown[]) => mockAsk(...(a as [])),
  setGroupOnProfile: (...a: unknown[]) => mockShow(...(a as [])),
  listSeasons: () => Promise.resolve(mockSeasons),
  saveSeason: (...a: unknown[]) => mockSave(...(a as [])),
  deleteSeason: jest.fn(),
}));

beforeEach(() => {
  mockRole = 'owner';
  mockVisibility = 'private';
  mockSeasons = [];
  jest.clearAllMocks();
});

test('the owner is asked before the group goes public', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
  await render(<GroupPrivacyScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'Public' }));
  expect(alert.mock.calls[0][0]).toBe('Make this group public?');
  expect(mockVis).toHaveBeenCalledWith('g1', 'public');
  alert.mockRestore();
});

test('a public group can stop taking requests to join', async () => {
  mockVisibility = 'public';
  mockRole = 'admin';
  await render(<GroupPrivacyScreen />);
  await fireEvent(await screen.findByLabelText('Ask to join'), 'valueChange', false);
  expect(mockAsk).toHaveBeenCalledWith('g1', false);
});

test('a member only decides about their own profile', async () => {
  mockVisibility = 'public';
  mockRole = 'member';
  await render(<GroupPrivacyScreen />);
  expect(await screen.findByText(/Only the owner can change this/)).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.queryByLabelText('Ask to join')).toBeNull();
  await fireEvent(screen.getByLabelText('Show this group on my profile'), 'valueChange', false);
  expect(mockShow).toHaveBeenCalledWith('g1', false);
});

test("the owner of a discreet group picks what members see of each other", async () => {
  mockVisibility = 'discreet';
  await render(<GroupPrivacyScreen />);
  expect(await screen.findByRole('radio', { name: 'Everything' })).toBeSelected();
  await fireEvent.press(screen.getByRole('radio', { name: 'Ranks only' }));
  await waitFor(() => expect(mockView).toHaveBeenCalledWith('g1', 'ranks'));
});

test('its members are told, and other groups have no such choice', async () => {
  mockVisibility = 'discreet';
  mockRole = 'member';
  const { unmount } = await render(<GroupPrivacyScreen />);
  expect(await screen.findByText('Everything')).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();
  await unmount();
  mockVisibility = 'private';
  mockRole = 'owner';
  await render(<GroupPrivacyScreen />);
  expect(await screen.findByRole('radio', { name: 'Private' })).toBeSelected();
  expect(screen.queryByText('What members see')).toBeNull();
});

test('a season needs a name, then saves with its dates; tapping one edits it', async () => {
  await render(<SeasonsScreen />);
  expect(await screen.findByRole('button', { name: 'Create' })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Name'), ' Spring 2027 ');
  mockSeasons = [{ id: 's1', name: 'Spring 2027', startsOn: '2027-03-29', endsOn: '2027-06-11', startsAt: '2027-03-29T08:00:00Z', endsAt: '2027-06-12T08:00:00Z', nights: 0, leader: null }];
  await fireEvent.press(screen.getByRole('button', { name: 'Create' }));
  await waitFor(() => expect(mockSave).toHaveBeenCalledWith('g1', expect.objectContaining({ name: 'Spring 2027', startsOn: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) })));
  await fireEvent.press(await screen.findByRole('button', { name: 'Change Spring 2027' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(mockSave).toHaveBeenLastCalledWith('g1', expect.objectContaining({ id: 's1', startsOn: '2027-03-29', endsOn: '2027-06-11' })));
});
