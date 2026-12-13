import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { NewGroupScreen } from '../NewGroupScreen';
import { createGroup } from '../../../api/groups';

jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn() } }));
jest.mock('../../../api/groups', () => ({ createGroup: jest.fn() }));

const create = createGroup as jest.Mock;

beforeEach(() => {
  create.mockReset();
  (router.replace as jest.Mock).mockReset();
});

test('asks for a name before creating', async () => {
  await render(<NewGroupScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Create group' }));
  expect(await screen.findByText('Give the group a name (up to 60 characters).')).toBeTruthy();
  expect(create).not.toHaveBeenCalled();
});

test('creates the group in the chosen currency and opens it', async () => {
  create.mockResolvedValue({ id: 'g1' });
  await render(<NewGroupScreen />);
  await fireEvent.changeText(screen.getByLabelText('Group name'), ' Friday Night ');
  await fireEvent.press(screen.getByRole('radio', { name: 'CAD' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Create group' }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/group/g1'));
  expect(create).toHaveBeenCalledWith('Friday Night', 'CAD');
});
