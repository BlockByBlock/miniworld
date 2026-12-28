import { strict as assert } from 'node:assert';
import test from 'node:test';

import { WORLD_DATA } from '../src/world-data.js';
import { createRunTracker } from '../src/run-tracker.js';
import { HERO_PREFS_KEY, readHeroPrefs, writeHeroPrefs } from '../src/hero-prefs.js';
import {
  CHECKPOINT_KEY, clearCheckpoint, heroChoiceFromCheckpoint, readCheckpoint, writeCheckpoint,
} from '../src/save-game.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

const checkpoint = {
  roomId: 'westGate',
  position: { x: -26, z: 9 },
  discoveredRooms: ['entrance', 'hub', 'westGate'],
  playerHp: 64,
  inventory: ['healingDraft', 'emberCharm', null, null, null, null],
  equippedSlot: 1,
  seals: { west: false, east: false },
  archiveKey: false,
  openedChests: ['hub-cache'],
  deadEnemies: ['boneguard-captain'],
  loot: [{ itemId: 'frostRune', x: -24, z: 8 }],
  gates: [{ corridorId: 'entry-corridor', wallRoomId: 'hub', visibleFrames: ['entrance', 'hub'] }],
};

test('round-trips a checkpoint and clears it', () => {
  const storage = memoryStorage();
  writeCheckpoint(storage, checkpoint);
  assert.deepEqual(readCheckpoint(storage, WORLD_DATA), { ...checkpoint, version: 1 });
  for (const livingWardenThralls of [[], ['warden-thrall-east']]) {
    const withThralls = { ...checkpoint, livingWardenThralls };
    writeCheckpoint(storage, withThralls);
    assert.deepEqual(readCheckpoint(storage, WORLD_DATA), { ...withThralls, version: 1 });
  }
  const withStats = { ...checkpoint, runStats: createRunTracker().snapshot(12.5) };
  writeCheckpoint(storage, withStats);
  assert.deepEqual(readCheckpoint(storage, WORLD_DATA), { ...withStats, version: 1 });
  const withHeroAndHeroic = {
    ...checkpoint, difficulty: 'heroic', heroId: 'beastmaster', signatureId: 'callThePack', talentId: 'stampede', companions: ['wolf', 'bull'],
  };
  writeCheckpoint(storage, withHeroAndHeroic);
  assert.deepEqual(readCheckpoint(storage, WORLD_DATA), { ...withHeroAndHeroic, version: 1 });
  clearCheckpoint(storage);
  assert.equal(readCheckpoint(storage, WORLD_DATA), null);
});

test('discards checkpoints that do not match the current world', () => {
  const stale = [
    { ...checkpoint, version: 0 },
    { ...checkpoint, roomId: 'missingRoom' },
    { ...checkpoint, deadEnemies: ['missing-spawn'] },
    { ...checkpoint, openedChests: ['missing-chest'] },
    { ...checkpoint, livingWardenThralls: ['missing-thrall'] },
    { ...checkpoint, livingWardenThralls: null },
    { ...checkpoint, equippedSlot: 0 },
    { ...checkpoint, equippedSlot: '1' },
    { ...checkpoint, position: { x: 0, z: 9 } },
    { ...checkpoint, playerHp: 0 },
    { ...checkpoint, difficulty: 'nightmare' },
    { ...checkpoint, companions: 'wolf' },
    { ...checkpoint, runStats: null },
    { ...checkpoint, runStats: { ...createRunTracker().snapshot(12.5), healsUsed: -1 } },
    { ...checkpoint, gates: [{ corridorId: 'entry-corridor', wallRoomId: 'hub' }] },
  ];
  for (const value of stale) {
    const storage = memoryStorage();
    storage.setItem(CHECKPOINT_KEY, JSON.stringify({ ...value, version: value.version ?? 1 }));
    assert.equal(readCheckpoint(storage, WORLD_DATA), null, JSON.stringify(value).slice(0, 80));
  }
  const corrupt = memoryStorage();
  corrupt.setItem(CHECKPOINT_KEY, '{not json');
  assert.equal(readCheckpoint(corrupt, WORLD_DATA), null);
});

test('a run saved with an Oath resumes as the matching hero', () => {
  const heroFor = (extra) => {
    const storage = memoryStorage();
    writeCheckpoint(storage, { ...checkpoint, ...extra });
    const { heroId, signatureId, talentId } = heroChoiceFromCheckpoint(readCheckpoint(storage, WORLD_DATA), WORLD_DATA);
    return [heroId, signatureId, talentId];
  };
  const oath = (id) => ({ skillAllocation: { classId: 'knight', oath: id, ranks: { van_edge: 2 }, choices: {} } });
  assert.deepEqual(heroFor(oath('vanguard')), ['knight', 'whirlwind', null]);
  assert.deepEqual(heroFor(oath('pyromancy')), ['mage', 'pyroclasm', null]);
  assert.deepEqual(heroFor(oath('rimeguard')), ['mage', 'glacialNova', null]);
  assert.deepEqual(heroFor({}), ['knight', 'whirlwind', null], 'a save from before Oaths');
  // Something removed later costs the choice, never the run.
  assert.deepEqual(heroFor({ heroId: 'mage', signatureId: 'gone', talentId: 'gone' }), ['mage', 'pyroclasm', null]);
});

test('remembers the last hero with their own key 6 spell and talent, and clears retired builds', () => {
  const { heroes } = WORLD_DATA;
  const storage = memoryStorage();
  storage.setItem('forgotten-crypt:builds', '[]');
  assert.deepEqual(readHeroPrefs(storage, heroes), { heroId: 'knight', signatures: {}, talents: {} });
  assert.equal(storage.getItem('forgotten-crypt:builds'), null);

  const prefs = { heroId: 'mage', signatures: { mage: 'glacialNova' }, talents: { mage: 'shatter', knight: 'cleaving_edge' } };
  writeHeroPrefs(storage, prefs);
  assert.deepEqual(readHeroPrefs(storage, heroes), prefs);

  storage.setItem(HERO_PREFS_KEY, JSON.stringify({ heroId: 'toString', signatures: { mage: 'gone' }, talents: 4 }));
  assert.deepEqual(readHeroPrefs(storage, heroes), { heroId: 'knight', signatures: {}, talents: {} });
  storage.setItem(HERO_PREFS_KEY, '{not json');
  assert.equal(readHeroPrefs(storage, heroes).heroId, 'knight');
  assert.equal(readHeroPrefs(null, heroes).heroId, 'knight');
});

test('treats blocked storage as no checkpoint', () => {
  const blocked = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
    removeItem() { throw new Error('blocked'); },
  };
  assert.equal(readCheckpoint(blocked, WORLD_DATA), null);
  assert.doesNotThrow(() => writeCheckpoint(blocked, checkpoint));
  assert.doesNotThrow(() => clearCheckpoint(blocked));
  assert.equal(readCheckpoint(null, WORLD_DATA), null);
});
