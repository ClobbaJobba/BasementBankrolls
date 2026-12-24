import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { followGroup } from '../../../api/groupPage';
import { followUser, hideSuggestion } from '../../../api/people';
import { FeedScreen } from '../FeedScreen';
import { alternate, chunk } from '../suggestions';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../api/photos', () => ({ signPhotoUrls: () => Promise.resolve({ 's1/p.jpg': 'https://x/p.jpg' }) }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../api/groupPage', () => ({ followGroup: jest.fn(() => Promise.resolve()) }));
jest.mock('../../../api/groupSearch', () => ({
  ...jest.requireActual('../../../api/groupSearch'),
  listSuggestedGroups: jest.fn(() =>
    Promise.resolve([
      {
        id: 'g1', name: 'Chapter House', avatarPath: null, players: 14, followers: 86, following: false, isMember: false,
        friendsPlaying: 2, playingNames: ['Ryan', 'Jess'], friendsFollowing: 0, followingNames: [], friendsOfFriends: 0, viaName: null,
        latest: { sessionId: 's1', title: 'Quad nines on the river', photoPath: 's1/p.jpg' },
      },
    ]),
  ),
}));
jest.mock('../../../ui/Avatar', () => ({ Avatar: () => null }));
jest.mock('../../../api/feed', () => ({ getFeed: () => Promise.resolve([]), markFeedSeen: () => Promise.resolve() }));
jest.mock('../../../api/people', () => ({
  ...jest.requireActual('../../../api/people'),
  listPeopleYouMayKnow: jest.fn(() =>
    Promise.resolve([
      { id: 'u1', username: 'owen_k', displayName: 'Owen', mutualCount: 2, mutualNames: ['Ryan', 'Jess'], groupName: null, sessionsTogether: 0 },
      { id: 'u2', username: 'bella', displayName: 'Bella', mutualCount: 0, mutualNames: [], groupName: 'Friday', sessionsTogether: 3 },
    ]),
  ),
  followUser: jest.fn(() => Promise.resolve('pending')),
  hideSuggestion: jest.fn(() => Promise.resolve()),
}));

test('an empty feed fills with people you may know, each saying why', async () => {
  await render(<FeedScreen />);
  expect(await screen.findByText('People you may know')).toBeTruthy();
  expect(screen.getByText('Friends with Ryan and Jess')).toBeTruthy();
  expect(screen.getByText('Plays in Friday')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Follow, Owen' }));
  await waitFor(() => expect(followUser).toHaveBeenCalledWith('u1'));
  expect(await screen.findByRole('button', { name: 'Requested, Owen' })).toBeTruthy(); // a private profile
});

test('✕ hides the people in the card for good', async () => {
  await render(<FeedScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Hide these suggestions' }));
  expect(screen.queryByText('People you may know')).toBeNull();
  expect(hideSuggestion).toHaveBeenCalledWith('person', 'u1');
  expect(hideSuggestion).toHaveBeenCalledWith('person', 'u2');
});

test('cards of six, taking turns between kinds', () => {
  expect(chunk([1, 2, 3, 4, 5, 6, 7], 6)).toEqual([[1, 2, 3, 4, 5, 6], [7]]);
  expect(alternate(['p1', 'p2', 'p3'], ['g1'])).toEqual(['p1', 'g1', 'p2', 'p3']);
});

test('a suggested group card: why, its latest night, Follow and See the group', async () => {
  await render(<FeedScreen />);
  expect(await screen.findByText('Suggested group')).toBeTruthy();
  expect(screen.getByText('Ryan and Jess play here')).toBeTruthy();
  expect(await screen.findByText('Quad nines on the river')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Follow, Chapter House' }));
  await waitFor(() => expect(followGroup).toHaveBeenCalledWith('g1', true));
  await fireEvent.press(screen.getByRole('button', { name: 'Hide Chapter House' }));
  expect(hideSuggestion).toHaveBeenCalledWith('group', 'g1');
  expect(screen.queryByText('Suggested group')).toBeNull();
});
