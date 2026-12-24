import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { addKnownErrors } from '../../../api/rpc';
import { CommentsScreen } from '../CommentsScreen';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: () => mockBack() }, useLocalSearchParams: () => ({ key: 'group:s1:' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { display_name: 'Alice', avatar_url: null } }) }));
const mockGet = jest.fn();
const mockAdd = jest.fn();
const mockLike = jest.fn();
jest.mock('../../../api/feed', () => ({
  getPostComments: (...a: unknown[]) => mockGet(...a),
  addPostComment: (...a: unknown[]) => mockAdd(...a),
  deletePostComment: jest.fn(),
  toggleCommentLike: (...a: unknown[]) => mockLike(...a),
}));

const comment = (id: string, username: string, body: string) => ({
  id, userId: username, name: username, username, avatar: null, body, createdAt: '2026-12-13T20:00:00Z', canDelete: false,
});

test('shows a post’s comments and sends yours with the send button', async () => {
  mockGet.mockResolvedValue([comment('c1', 'dave', 'nice run')]);
  mockAdd.mockResolvedValue(comment('c2', 'alice', 'thanks!'));
  await render(<CommentsScreen />);
  expect(await screen.findByText('nice run')).toBeTruthy();
  expect(mockGet).toHaveBeenCalledWith('group:s1:');
  // Nothing to send yet: the button is off.
  expect(screen.getByLabelText('Send comment')).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Add a comment'), 'thanks!');
  await fireEvent.press(screen.getByLabelText('Send comment'));
  expect(mockAdd).toHaveBeenCalledWith('group:s1:', 'thanks!');
  expect(await screen.findByText('thanks!')).toBeTruthy();
});

test('says so when nobody has commented', async () => {
  mockGet.mockResolvedValue([]);
  await render(<CommentsScreen />);
  expect(await screen.findByText(/No comments yet/)).toBeTruthy();
});

test('the sheet closes from its X or by tapping above it', async () => {
  mockGet.mockResolvedValue([]);
  await render(<CommentsScreen />);
  await screen.findByText(/No comments yet/);
  await fireEvent.press(screen.getByLabelText('Close'));
  await fireEvent.press(screen.getByLabelText('Close comments'));
  expect(mockBack).toHaveBeenCalledTimes(2);
});

test("members' comments come first with a badge, then followers', and each can be liked", async () => {
  mockGet.mockResolvedValue([
    { ...comment('c1', 'manav', 'of course'), isMember: true, likes: 12 },
    { ...comment('c2', 'tk_alum09', 'great photos'), isFollower: true },
  ]);
  mockLike.mockResolvedValue({ ...comment('c1', 'manav', 'of course'), liked: true, likes: 13 });
  await render(<CommentsScreen />);
  expect(await screen.findByText('Members · 1')).toBeTruthy();
  expect(screen.getByText('Followers · 1')).toBeTruthy();
  expect(screen.getAllByText('Member')).toHaveLength(1);
  await fireEvent.press(screen.getByRole('button', { name: "Like manav's comment, 12 likes" }));
  expect(mockLike).toHaveBeenCalledWith('c1');
  expect(await screen.findByRole('button', { name: "Unlike manav's comment, 13 likes" })).toBeTruthy();
});

test('someone who does not follow the group is told to', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  addKnownErrors(['follow_to_comment']);
  mockGet.mockResolvedValue([]);
  mockAdd.mockRejectedValue({ message: 'follow_to_comment' });
  await render(<CommentsScreen />);
  await fireEvent.changeText(await screen.findByLabelText('Add a comment'), 'hi');
  await fireEvent.press(screen.getByLabelText('Send comment'));
  await waitFor(() => expect(alert).toHaveBeenCalledWith('Follow to comment', expect.any(String)));
  alert.mockRestore();
});
