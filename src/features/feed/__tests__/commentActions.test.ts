import { Alert, type AlertButton } from 'react-native';

import { commentOptions } from '../commentActions';

const mockReport = jest.fn((..._a: string[]) => Promise.resolve());
const mockBlock = jest.fn((_id: string) => Promise.resolve());
jest.mock('../../../api/account', () => ({ reportUser: (...a: string[]) => mockReport(...a), blockUser: (id: string) => mockBlock(id) }));

const comment = { id: 'c1', userId: 'dave', name: 'Dave', username: 'dave', body: 'rude words', canDelete: false };
const on = { onDelete: jest.fn(), onBlocked: jest.fn() };
const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
const prompt = jest.spyOn(Alert, 'prompt').mockImplementation(() => undefined);
const buttons = () => alert.mock.calls.at(-1)![2]!;
const press = (text: string) => buttons().find((b) => b.text === text)!.onPress!();
beforeEach(() => jest.clearAllMocks());

test("someone else's comment can be reported, and the report says what it said", async () => {
  commentOptions(comment, 'me', on)!();
  expect(buttons().map((b) => b.text)).toEqual(['Report comment', 'Block @dave', 'Cancel']);
  press('Report comment');
  (prompt.mock.calls[0][2] as AlertButton[])[1].onPress!(' Mean ');
  expect(mockReport).toHaveBeenCalledWith('dave', 'Comment c1 "rude words": Mean');
});

test('blocking asks first', async () => {
  commentOptions({ ...comment, canDelete: true }, 'me', on)!();
  expect(buttons().map((b) => b.text)).toContain('Delete comment');
  press('Block @dave');
  expect(mockBlock).not.toHaveBeenCalled();
  press('Block');
  await Promise.resolve();
  expect(mockBlock).toHaveBeenCalledWith('dave');
  expect(on.onBlocked).toHaveBeenCalled();
});

test('your own can only be deleted', () => {
  commentOptions({ ...comment, userId: 'me', canDelete: true }, 'me', on)!();
  expect(buttons().map((b) => b.text)).toEqual(['Delete comment', 'Cancel']);
  expect(commentOptions({ ...comment, userId: 'me' }, 'me', on)).toBeUndefined();
});
