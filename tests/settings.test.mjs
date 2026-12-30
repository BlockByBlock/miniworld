import { strict as assert } from 'node:assert';
import test from 'node:test';

import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  VALID_FPS_CAPS,
  fpsCapLabel,
  nextFpsCap,
  normalizeSettings,
  readSettings,
  writeSettings,
} from '../src/settings.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
}

test('normalizes settings with safe defaults and respects prefersReducedMotion', () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings(null, { prefersReducedMotion: true }), {
    fpsCap: '30',
    reducedMotion: true,
    autoLoot: true,
  });
  assert.deepEqual(normalizeSettings({ fpsCap: '120', reducedMotion: 'yes', autoLoot: 0 }), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings({ fpsCap: '30', reducedMotion: false, autoLoot: false }, { prefersReducedMotion: true }), {
    fpsCap: '30',
    reducedMotion: false,
    autoLoot: false,
  });
});

test('round-trips settings through storage and tolerates blocked or corrupted storage', () => {
  const storage = createMemoryStorage();
  writeSettings(storage, { fpsCap: '30', reducedMotion: true, autoLoot: false });
  assert.deepEqual(readSettings(storage), { fpsCap: '30', reducedMotion: true, autoLoot: false });

  storage.setItem(SETTINGS_KEY, '{not-valid-json');
  assert.deepEqual(readSettings(storage), DEFAULT_SETTINGS);

  const throwingStorage = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('quota'); },
  };
  assert.doesNotThrow(() => writeSettings(throwingStorage, { fpsCap: '60', reducedMotion: false, autoLoot: true }));
  assert.deepEqual(readSettings(throwingStorage), DEFAULT_SETTINGS);
  assert.deepEqual(readSettings(null), DEFAULT_SETTINGS);
});

test('a new player starts at 30 FPS, and whoever chose something else keeps it', () => {
  const storage = createMemoryStorage();
  assert.equal(readSettings(storage).fpsCap, '30');
  for (const fpsCap of ['auto', '60']) {
    writeSettings(storage, { ...DEFAULT_SETTINGS, fpsCap });
    assert.equal(readSettings(storage).fpsCap, fpsCap);
  }
});

test('cycles frame-rate caps cleanly and formats labels', () => {
  assert.deepEqual(VALID_FPS_CAPS, ['auto', '60', '30']);
  assert.equal(nextFpsCap('auto'), '60');
  assert.equal(nextFpsCap('60'), '30');
  assert.equal(nextFpsCap('30'), 'auto');
  assert.equal(nextFpsCap('unknown'), 'auto');

  assert.equal(fpsCapLabel('auto'), 'Auto');
  assert.equal(fpsCapLabel('60'), '60 FPS');
  assert.equal(fpsCapLabel('30'), '30 FPS (Low power)');
});
