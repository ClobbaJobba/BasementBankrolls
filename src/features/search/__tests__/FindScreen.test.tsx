import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { findPeople, followUser, hideSuggestion, listPeopleYouMayKnow } from '../../../api/people';
import { followGroup } from '../../../api/groupPage';
import { listSuggestedGroups, searchGroups } from '../../../api/groupSearch';
import { FindScreen, foundReason } from '../FindScreen';

let mockTab: string | undefined = 'people';
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p), back: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ tab: mockTab }),
}));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../ui/Avatar', () => ({ Avatar: () => null }));
jest.mock('../../../api/groupPage', () => ({ followGroup: jest.fn(() => Promise.resolve()) }));
jest.mock('../../../api/groupSearch', () => ({
  ...jest.requireActual('../../../api/groupSearch'),
  listSuggestedGroups: jest.fn(),
  searchGroups: jest.fn(),
}));
jest.mock('../../../api/people', () => ({
  ...jest.requireActual('../../../api/people'),
  findPeople: jest.fn(),
  listPeopleYouMayKnow: jest.fn(),
  followUser: jest.fn(),
  hideSuggestion: jest.fn(),
}));

const owen = { id: 'u1', username: 'owen_k', displayName: 'Owen', mutualCount: 1, mutualNames: ['Ryan'], groupName: null, sessionsTogether: 0 };

const ties = { friendsPlaying: 0, playingNames: [], friendsFollowing: 0, followingNames: [], friendsOfFriends: 0, viaName: null };
const group = (id: string, name: string, extra: object) => ({ id, name, avatarPath: null, players: 9, followers: 31, following: false, isMember: false, ...ties, ...extra });

beforeEach(() => {
  jest.clearAllMocks();
  mockTab = 'people';
  (listSuggestedGroups as jest.Mock).mockResolvedValue([
    group('g1', 'Chapter House', { players: 14, followers: 86, friendsPlaying: 2, playingNames: ['Ryan', 'Jess'] }),
    group('g2', 'Late Table', { friendsOfFriends: 3, viaName: 'Ryan' }),
  ]);
  (searchGroups as jest.Mock).mockResolvedValue([]);
  (listPeopleYouMayKnow as jest.Mock).mockResolvedValue([owen]);
  (findPeople as jest.Mock).mockResolvedValue([]);
  (followUser as jest.Mock).mockResolvedValue('active');
  (hideSuggestion as jest.Mock).mockResolvedValue(undefined);
});

test('before typing: people you may know, with why, Follow and ✕', async () => {
  await render(<FindScreen />);
  expect(await screen.findByText('People you may know')).toBeTruthy();
  expect(screen.getByText('Friends with Ryan')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Follow, Owen' }));
  await waitFor(() => expect(followUser).toHaveBeenCalledWith('u1'));
  expect(await screen.findByRole('button', { name: 'Following, Owen' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Hide Owen' }));
  expect(hideSuggestion).toHaveBeenCalledWith('person', 'u1');
  expect(await screen.findByText('Find people')).toBeTruthy();
});

test('typing searches by name, with follow status in the row', async () => {
  (findPeople as jest.Mock).mockResolvedValue([
    { id: 'u2', username: 'ryan', displayName: 'Ryan', mutualCount: 0, iFollow: 'active', followsMe: true },
    { id: 'u3', username: 'rykim', displayName: 'Ryan Kim', mutualCount: 3, iFollow: null, followsMe: false },
    { id: 'u4', username: 'brye', displayName: 'Bryce', mutualCount: 0, iFollow: 'pending', followsMe: false },
  ]);
  await render(<FindScreen />);
  await fireEvent.changeText(screen.getByLabelText('Search people'), 'ry');
  expect(await screen.findByRole('button', { name: 'Following, Ryan' })).toBeTruthy();
  expect(screen.getByText('Friends')).toBeTruthy();
  expect(screen.getByText('3 friends in common')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Follow, Ryan Kim' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Requested, Bryce' })).toBeTruthy();
  expect(findPeople).toHaveBeenLastCalledWith('ry');
});

test('nothing found', async () => {
  await render(<FindScreen />);
  await fireEvent.changeText(screen.getByLabelText('Search people'), 'zzq');
  expect(await screen.findByText('No one by that name')).toBeTruthy();
});

test('reasons for a search result', () => {
  expect(foundReason({ id: 'a', username: 'a', displayName: 'A', mutualCount: 0, iFollow: null, followsMe: true })).toBe('Follows you');
  expect(foundReason({ id: 'a', username: 'a', displayName: 'A', mutualCount: 1, iFollow: null, followsMe: false })).toBe('1 friend in common');
  expect(foundReason({ id: 'a', username: 'a', displayName: 'A', mutualCount: 0, iFollow: null, followsMe: false })).toBeNull();
});

test('groups first: suggestions grouped by how close they are, each saying why', async () => {
  mockTab = undefined;
  await render(<FindScreen />);
  expect(await screen.findByText('Your friends play or follow')).toBeTruthy();
  expect(screen.getByText('Ryan and Jess play here')).toBeTruthy();
  expect(screen.getByText('14 players · 86 followers')).toBeTruthy();
  expect(screen.getByText('Friends of friends')).toBeTruthy();
  expect(screen.getByText('3 friends of Ryan play here')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Follow, Chapter House' }));
  await waitFor(() => expect(followGroup).toHaveBeenCalledWith('g1', true));
  expect(await screen.findByRole('button', { name: 'Following, Chapter House' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Hide Late Table' }));
  expect(hideSuggestion).toHaveBeenCalledWith('group', 'g2');
  expect(screen.queryByText('Friends of friends')).toBeNull();
  await fireEvent.press(screen.getByRole('link'));
  expect(mockPush).toHaveBeenCalledWith('/group/new?tab=join');
});

test('searching groups: yours say so, others have Follow or No connections yet', async () => {
  mockTab = undefined;
  (searchGroups as jest.Mock).mockResolvedValue([
    group('g3', 'River House', { isMember: true }),
    group('g4', 'Full House Fridays', {}),
  ]);
  await render(<FindScreen />);
  await fireEvent.changeText(screen.getByLabelText('Search groups'), 'house');
  expect(await screen.findByText("You're a member")).toBeTruthy();
  expect(screen.getByText('No connections yet')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Follow, Full House Fridays' })).toBeTruthy();
  expect(searchGroups).toHaveBeenLastCalledWith('house');
});
