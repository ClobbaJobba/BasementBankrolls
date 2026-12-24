import { hostedBy, inviteText, myAnswerText, nightDay, personBadge, seatsLeftText, seatsText, setupText, waitlistCount } from '../nightText';
import { gameNight } from '../testNight';

const at = (y: number, m: number, d: number, h: number) => new Date(y, m, d, h).toISOString();

test('the day reads as Tonight, Today, Tomorrow or the date', () => {
  const now = new Date(2026, 11, 18, 9);
  expect(nightDay(at(2026, 11, 18, 20), now)).toBe('Tonight');
  expect(nightDay(at(2026, 11, 18, 14), now)).toBe('Today');
  expect(nightDay(at(2026, 11, 19, 1), now)).toBe('Tomorrow');
  expect(nightDay(at(2026, 11, 25, 20), now)).toBe('Fri Dec 25');
  expect(nightDay(at(2027, 0, 1, 20), new Date(2026, 11, 31, 23))).toBe('Tomorrow');
});

test('seats count people with one, and the rest wait', () => {
  expect(seatsText({ seats: 6, inCount: 8 })).toBe('6 of 6 in');
  expect(waitlistCount({ seats: 6, inCount: 8 })).toBe(2);
  expect(seatsText({ seats: null, inCount: 8 })).toBe('8 in');
  expect(waitlistCount({ seats: null, inCount: 8 })).toBe(0);
  expect(seatsLeftText({ seats: 6, inCount: 5 })).toBe('1 seat left');
  expect(seatsLeftText({ seats: 6, inCount: 6 })).toBe('Full, so In joins the waitlist');
  expect(seatsLeftText({ seats: null, inCount: 6 })).toBeNull();
});

test('your answer, and the badge others see', () => {
  expect(myAnswerText({ myAnswer: 'in', myPlace: 6, seats: 6 })).toBe('In');
  expect(myAnswerText({ myAnswer: 'in', myPlace: 8, seats: 6 })).toBe('Waitlist, number 2');
  expect(myAnswerText({ myAnswer: null, myPlace: null, seats: 6 })).toBe('Not answered');
  expect(personBadge({ answer: 'in', place: 7, seated: false }, 6).title).toBe('Waitlist 1');
  expect(personBadge({ answer: 'in', place: 1, seated: true }, 6).title).toBe('In');
  expect(personBadge({ answer: null, place: null, seated: false }, 6).title).toBe('No answer');
});

test('the setup and the host', () => {
  expect(setupText(gameNight({ presetName: '$20 Friday' }))).toBe('$20 Friday · NLH $0.10/$0.20');
  expect(hostedBy(gameNight(), 'sam')).toBe('hosted by you');
  expect(hostedBy(gameNight(), 'me')).toBe('hosted by Sam');
  expect(hostedBy(gameNight({ hostId: null, hostName: null }), undefined)).toBeNull();
});

test('an invite never has the address', () => {
  const text = inviteText(gameNight({ address: '12 Elm St' }), 'K7QM3P');
  expect(text).toBe("Friday crew, Fri Jan 1, 8:00 PM at Sam's place. Say if you're in on Basement Bankrolls. New to the group? Join with the code K7QM3P.");
});
