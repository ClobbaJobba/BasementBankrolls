import { gameNight } from '../testNight';
import { defaultNightTime, newPlan, planOf, planParam, readPlan, stepSeats } from '../plan';

test('a new night defaults to the next 8 PM', () => {
  expect(defaultNightTime(new Date(2026, 11, 18, 12))).toEqual(new Date(2026, 11, 18, 20));
  expect(defaultNightTime(new Date(2026, 11, 31, 19, 30))).toEqual(new Date(2027, 0, 1, 20));
});

test('seats step from no limit to 6, up to 50, and back down to no limit', () => {
  expect(stepSeats(null, 1)).toBe(6);
  expect(stepSeats(null, -1)).toBeUndefined();
  expect(stepSeats(6, 1)).toBe(7);
  expect(stepSeats(2, -1)).toBeNull();
  expect(stepSeats(50, 1)).toBeUndefined();
});

test('a plan survives the trip to the setup page', () => {
  const plan = { ...newPlan(new Date(2026, 11, 18, 12)), place: 'Sam & Mo\'s "den"', address: '12 Elm St #4', seats: 8, note: '50% off + snacks?' };
  expect(readPlan(decodeURIComponent(planParam(plan)))).toEqual(plan);
  expect(readPlan(decodeURIComponent(planParam(planOf(gameNight()), 'n1')))).toMatchObject({ nightId: 'n1', place: "Sam's place", seats: null });
  expect(readPlan(undefined)).toBeNull();
});
