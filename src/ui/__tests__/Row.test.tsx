import { render, screen } from '@testing-library/react-native';

import { Row } from '../Card';

test('the time sits on the same line as the title, with the host and game type below', async () => {
  await render(<Row left="Friday game" aside="Dec 13, 8:00 PM – 10:15 PM · 2h 15m" sub={'Hosted by Alice\nPoker'} />);
  expect(screen.getByText('Friday game  Dec 13, 8:00 PM – 10:15 PM · 2h 15m')).toBeTruthy();
  expect(screen.getByText('Hosted by Alice\nPoker')).toBeTruthy();
});
