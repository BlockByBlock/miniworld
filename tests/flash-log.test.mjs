import { strict as assert } from 'node:assert';
import test from 'node:test';
import { darkenedShare } from '../src/flash-log.js';

const picture = (...levels) => levels.flatMap((level) => [level, level, level, 255]);

test('tells a picture that goes black from one that only changes a little', () => {
  const village = picture(150, 120, 90, 60);
  assert.equal(darkenedShare(village, village), 0);
  assert.equal(darkenedShare(village, picture(130, 100, 80, 50)), 0);
  assert.equal(darkenedShare(village, picture(0, 0, 0, 0)), 1);
  assert.equal(darkenedShare(village, picture(150, 8, 8, 60)), 0.5);
  // What was dark already cannot flash.
  assert.equal(darkenedShare(picture(20, 20, 20, 20), picture(0, 0, 0, 0)), 0);
});
