import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ChooseUsernameScreen } from '../ChooseUsernameScreen';
import { claimUsername } from '../../../api/profile';
import { ApiError } from '../../../api/rpc';

jest.mock('../../../api/profile', () => ({ claimUsername: jest.fn() }));
const mockRefreshProfile = jest.fn();
jest.mock('../../../lib/auth', () => ({
  useAuth: () => ({ suggestedName: 'Lucas W', refreshProfile: mockRefreshProfile }),
}));

const claim = claimUsername as jest.Mock;

beforeEach(() => {
  claim.mockReset();
  mockRefreshProfile.mockReset();
});

test('pre-fills the display name from Apple', async () => {
  await render(<ChooseUsernameScreen />);
  expect(await screen.findByDisplayValue('Lucas W')).toBeTruthy();
});

test('explains a bad username before sending it', async () => {
  await render(<ChooseUsernameScreen />);
  await fireEvent.changeText(screen.getByLabelText('Username'), '1abc');
  expect(await screen.findByText('Usernames must start with a letter.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  expect(claim).not.toHaveBeenCalled();
});

test('shows "That username is taken." when the server says so', async () => {
  claim.mockRejectedValue(new ApiError('username_taken'));
  await render(<ChooseUsernameScreen />);
  await fireEvent.changeText(screen.getByLabelText('Username'), 'lucas');
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByText('That username is taken.')).toBeTruthy();
});

test('saves and reloads the profile on success', async () => {
  claim.mockResolvedValue({ id: 'u1', username: 'lucas', display_name: 'Lucas W' });
  await render(<ChooseUsernameScreen />);
  await fireEvent.changeText(screen.getByLabelText('Username'), 'Lucas');
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(mockRefreshProfile).toHaveBeenCalled());
  expect(claim).toHaveBeenCalledWith('lucas', 'Lucas W');
});

test('says so when the username saves but the profile cannot be loaded', async () => {
  claim.mockResolvedValue({});
  mockRefreshProfile.mockResolvedValue(false);
  await render(<ChooseUsernameScreen />);
  await fireEvent.changeText(screen.getByLabelText('Username'), 'lucas');
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByText(/Your username was saved, but your profile couldn't be loaded/)).toBeTruthy();
});
