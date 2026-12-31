import { strict as assert } from 'node:assert';
import test from 'node:test';
import { PICTURE_SECONDS, createStoryPicture } from '../src/ui/story-picture.js';

// A picture, a clock that only moves when it is told to, and a game that listens behind it.
function hang({ isThere = true } = {}) {
  const clock = { time: 0, waiting: [] };
  const image = Object.assign(new EventTarget(), {
    complete: isThere, naturalWidth: isThere ? 960 : 0, style: {}, source: '/first.webp', getAttribute: () => image.source,
  });
  Object.defineProperty(image, 'src', { set(src) { image.source = src; } });
  const input = new EventTarget();
  const picture = createStoryPicture({
    image, input, now: () => clock.time, wait: (run, milliseconds) => clock.waiting.push({ run, at: clock.time + milliseconds }),
  });
  const heard = [];
  let isGone = false;
  const pass = async (seconds) => {
    const end = clock.time + seconds * 1000;
    for (;;) {
      const next = clock.waiting.filter(({ at }) => at <= end).sort((first, second) => first.at - second.at)[0];
      if (!next) break;
      clock.waiting.splice(clock.waiting.indexOf(next), 1);
      clock.time = Math.max(clock.time, next.at);
      next.run();
    }
    clock.time = end;
    await new Promise((resolve) => { setImmediate(resolve); });
    return isGone;
  };
  const stay = () => {
    isGone = false;
    picture.stay().then(() => { isGone = true; });
    for (const type of ['keydown', 'pointerdown', 'pointerup', 'click']) input.addEventListener(type, () => heard.push(type));
  };
  const send = (type, fields = {}) => input.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { key: 'w', code: 'KeyW', ...fields }));
  return { heard, image, pass, picture, send, stay };
}

test('a picture stays for as long as it says, counted from when it came up', async () => {
  const there = hang();
  await there.pass(3);
  there.stay();
  assert.equal(await there.pass(PICTURE_SECONDS - 3.1), false);
  assert.equal(await there.pass(0.2), true, 'the time it was up while loading counts');
  // The next one takes a moment to arrive.
  there.picture.show('/second.webp');
  assert.equal(there.image.style.visibility, 'hidden');
  there.stay();
  await there.pass(1);
  there.image.dispatchEvent(new Event('load'));
  assert.equal(there.image.style.visibility, '');
  assert.equal(await there.pass(PICTURE_SECONDS - 0.1), false);
  assert.equal(await there.pass(0.2), true);
  // The same one again is a picture like any other.
  there.picture.show('/second.webp');
  there.stay();
  assert.equal(await there.pass(PICTURE_SECONDS - 0.1), false);
});

test('a picture that never comes keeps nobody waiting', async () => {
  const slow = hang({ isThere: false });
  slow.stay();
  assert.equal(await slow.pass(PICTURE_SECONDS + 0.1), true);
  const lost = hang();
  lost.picture.show('/gone.webp');
  lost.stay();
  lost.image.dispatchEvent(new Event('error'));
  assert.equal(await lost.pass(0), true);
});

test('any key or a tap goes on, and does nothing else', async () => {
  const keys = hang();
  keys.stay();
  // Still held from before, or no answer at all.
  for (const fields of [{ repeat: true }, { key: 'Shift', code: 'ShiftLeft' }, { ctrlKey: true }, { key: 'F5', code: 'F5' }]) keys.send('keydown', fields);
  keys.send('keyup');
  assert.equal(await keys.pass(0.1), false);
  const before = keys.heard.length;
  keys.send('keydown', { key: '1', code: 'Digit1' });
  assert.equal(await keys.pass(0.1), false, 'not before it is let go, or it would reach the game');
  keys.send('keydown', { key: '1', code: 'Digit1', repeat: true });
  keys.send('keyup', { key: '1', code: 'Digit1' });
  assert.equal(await keys.pass(0), true);
  assert.equal(keys.heard.length, before, 'the game never heard of it');
  keys.send('keydown');
  assert.equal(keys.heard.length, before + 1, 'and now it does again');

  const tap = hang();
  tap.stay();
  for (const type of ['pointerdown', 'pointerup', 'click']) tap.send(type);
  assert.equal(await tap.pass(0.1), true);
  assert.deepEqual(tap.heard, []);
});
