import test from 'node:test';
import assert from 'node:assert/strict';
import profile from '../orderflow/profile.js';

const level = (key, buyVolume, sellVolume) => ({ key: BigInt(key), price: key, buyVolume, sellVolume });

test('profile adds levels, resolves POC and value-area ties toward the lower price', () => {
  const result = profile.volumeProfile([
    { levels: [level(9, 2, 1), level(10, 3, 0), level(11, 0, 3)] },
    { levels: [level(10, 3, 0), level(14, 1, 0)] },
  ], { valueArea: 69 });
  assert.deepEqual([result.total, result.poc, result.val, result.vah], [13, 10, 9, 10]);
  assert.equal(result.levels[1].delta, 6);
  assert.equal(profile.volumeProfile([{ levels: [level(2, 5, 0), level(8, 5, 0)] }]).poc, 2);
  assert.equal(profile.volumeProfile([]), null);
});

test('diagonal compares immediate neighbors and only stacks adjacent same-side flags', () => {
  const levels = [level(1, 1, 2), level(2, 6, 2), level(3, 7, 2), level(4, 8, 16), level(6, 9, 21), level(7, 2, 0)];
  const marks = profile.imbalance(levels, { ratio: 3, minimum: 5, stack: 3 });
  assert.equal(marks.get(2n).buyStack, true);
  assert.equal(marks.get(4n).buyStack, true);
  assert.equal(marks.get(6n).buy, false, 'no price 5 denominator');
  assert.equal(marks.get(6n).sell, true, 'compares sell 6 to buy 7');
  assert.equal(marks.get(1n).buy, false, 'minimum volume');
  assert.equal(profile.imbalance(levels, { zero: true }).get(6n).buy, true);
});
