import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';
import { router } from 'expo-router';

import { NewGroupScreen, typedCode } from '../NewGroupScreen';
import { createGroup, requestToJoin, setGroupDescription, setGroupRules, updateGroupSettings } from '../../../api/groups';

let mockParams: { code?: string } = {};
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  // Renders the header's buttons, so tests can press them.
  Stack: {
    Screen: ({ options }: { options?: { headerRight?: () => unknown } }) => (options?.headerRight ? options.headerRight() : null),
  },
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../ui/Avatar', () => ({ Avatar: () => null }));
jest.mock('../../../api/avatars', () => ({ pickAvatar: jest.fn(), setGroupPicture: jest.fn() }));
jest.mock('../../../api/groups', () => ({
  ...jest.requireActual('../../../api/groups'),
  createGroup: jest.fn(),
  requestToJoin: jest.fn(),
  setGroupDescription: jest.fn(),
  setGroupRules: jest.fn(),
  updateGroupSettings: jest.fn(),
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
const mockFound = jest.fn(() => Promise.reject(new Error('invalid_invite')) as Promise<unknown>);
jest.mock('../../../api/groupPage', () => ({ groupFromCode: () => mockFound() }));

const create = createGroup as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (setGroupDescription as jest.Mock).mockResolvedValue(undefined);
  (updateGroupSettings as jest.Mock).mockResolvedValue(undefined);
});

test('Create stays off until there is a name', async () => {
  await render(<NewGroupScreen />);
  expect(screen.getByText('Your group')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Create' }));
  expect(create).not.toHaveBeenCalled();
});

test('creates the group with its description, currency and starters, and opens it', async () => {
  create.mockResolvedValue({ id: 'g1' });
  jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((o, cb) => cb(o.options.indexOf('CAD')));
  await render(<NewGroupScreen />);
  await fireEvent.changeText(screen.getByLabelText('Name'), ' Friday Night ');
  await fireEvent.changeText(screen.getByLabelText('Description'), 'Low stakes');
  await fireEvent.press(screen.getByRole('button', { name: 'Currency: USD' }));
  await fireEvent.press(screen.getByRole('tab', { name: 'Owner and admins' }));
  expect(screen.getByText('Friday Night')).toBeTruthy();
  expect(screen.getByText('Just you · CAD')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Create' }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/group/g1'));
  expect(create).toHaveBeenCalledWith('Friday Night', 'CAD');
  expect(setGroupDescription).toHaveBeenCalledWith('g1', 'Low stakes');
  expect(updateGroupSettings).toHaveBeenCalledWith('g1', { name: 'Friday Night', currency: 'CAD', sessionStarters: 'admins' });
});

test('joining with a code sends a request and says so', async () => {
  (requestToJoin as jest.Mock).mockResolvedValue({ groupId: 'g2', groupName: 'Sunday', status: 'requested', houseRules: 'No phones', bankDifferenceNote: 'We split it' });
  await render(<NewGroupScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Join' }));
  await fireEvent.changeText(screen.getByLabelText('Invite code'), 'k7q-m3p');
  expect(screen.getByText('P')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Join' }));
  expect(await screen.findByText('Request sent')).toBeTruthy();
  expect(screen.getByText('Sunday')).toBeTruthy();
  expect(screen.getByText('No phones')).toBeTruthy();
  expect(screen.getByText('We split it')).toBeTruthy();
  expect(requestToJoin).toHaveBeenCalledWith('K7QM3P');
});

test('a code for a group you are in opens it', async () => {
  (requestToJoin as jest.Mock).mockResolvedValue({ groupId: 'g2', groupName: 'Sunday', status: 'member' });
  await render(<NewGroupScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Join' }));
  await fireEvent.changeText(screen.getByLabelText('Invite code'), 'K7QM3P');
  await fireEvent.press(screen.getByRole('button', { name: 'Join' }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/group/g2'));
});

test('code boxes take letters and digits only, six at most', () => {
  expect(typedCode(' k7q-m3p9 ')).toBe('K7QM3P');
});

test('house rules and the bank note are saved with a new group', async () => {
  create.mockResolvedValue({ id: 'g1' });
  (setGroupRules as jest.Mock).mockResolvedValue(undefined);
  await render(<NewGroupScreen />);
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Friday');
  await fireEvent.changeText(screen.getByLabelText('House rules'), ' No phones ');
  await fireEvent.changeText(screen.getByLabelText("If the bank doesn't match"), 'We split it');
  await fireEvent.press(screen.getByRole('button', { name: 'Create' }));
  await waitFor(() => expect(setGroupRules).toHaveBeenCalledWith('g1', { houseRules: 'No phones', bankDifferenceNote: 'We split it' }));
});

test('a join link opens Join with the code filled in, and waits for you to tap Join', async () => {
  mockParams = { code: 'k7q2mx' };
  (requestToJoin as jest.Mock).mockClear();
  await render(<NewGroupScreen />);
  expect(screen.getByLabelText('Invite code').props.value).toBe('K7Q2MX');
  expect(screen.getByText('From your link. Tap Join to ask to join.')).toBeTruthy();
  expect(requestToJoin).not.toHaveBeenCalled();
  mockParams = {};
});

test('a whole code shows whose group it is, with the rest locked, before you ask', async () => {
  mockParams = { code: 'K7Q2MX' };
  mockFound.mockResolvedValueOnce({ id: 'g1', name: 'Chapter House Poker', avatar: null, description: 'Thursday nights.', visibility: 'private', isMember: false, host: 'Ryan', asked: false });
  (requestToJoin as jest.Mock).mockResolvedValueOnce({ groupId: 'g1', groupName: 'Chapter House Poker', status: 'requested', houseRules: null, bankDifferenceNote: null });
  await render(<NewGroupScreen />);
  expect(await screen.findByText('🔒 Private group · hosted by Ryan')).toBeTruthy();
  expect(screen.getByText('Members only')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Ask to join' }));
  expect(await screen.findByText('Request sent')).toBeTruthy();
  mockParams = {};
});
