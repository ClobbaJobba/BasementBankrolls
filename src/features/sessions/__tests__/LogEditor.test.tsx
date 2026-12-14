import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { LogEditor } from '../LogEditor';

const editor = (onSave: jest.Mock) => (
  <LogEditor label="Your log" placeholder="Your notes" initial={null} onSave={onSave} />
);

test('saves itself a moment after you stop typing, with no save button', async () => {
  jest.useFakeTimers();
  try {
    const onSave = jest.fn(async () => undefined);
    await render(editor(onSave));
    await fireEvent.changeText(screen.getByLabelText('Your log'), 'Ran hot');
    expect(screen.queryByRole('button', { name: 'Save log' })).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(1000));
    expect(onSave).toHaveBeenCalledWith('Ran hot');
    expect(await screen.findByText('Saved')).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

test('saves when you tap away from the box', async () => {
  const onSave = jest.fn(async () => undefined);
  await render(editor(onSave));
  await fireEvent.changeText(screen.getByLabelText('Your log'), 'Ran cold');
  await fireEvent(screen.getByLabelText('Your log'), 'blur');
  await waitFor(() => expect(onSave).toHaveBeenCalledWith('Ran cold'));
});
