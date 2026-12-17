import { newlySeen, splitBySeen } from '../seen';

test('unseen posts come first; posts without a seen flag count as seen', () => {
  const { unseen, seen } = splitBySeen([{ seen: true }, { seen: false }, {}]);
  expect(unseen).toHaveLength(1);
  expect(seen).toHaveLength(2);
});

test('a post is seen once its bottom edge is on screen', () => {
  const layouts = new Map([
    ['a', { y: 100, height: 200 }],
    ['b', { y: 320, height: 300 }],
    ['c', { y: 640, height: 200 }],
  ]);
  expect(newlySeen(layouts, { top: 0, height: 700 }, new Set())).toEqual(['a', 'b']);
  expect(newlySeen(layouts, { top: 200, height: 700 }, new Set(['a', 'b']))).toEqual(['c']);
});
