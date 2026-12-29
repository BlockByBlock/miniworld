import { strict as assert } from 'node:assert';
import test from 'node:test';

import { WORLD_DATA } from '../src/world-data.js';
import { createRunTracker } from '../src/run-tracker.js';
import { HERO_PREFS_KEY, readHeroPrefs, writeHeroPrefs } from '../src/hero-prefs.js';
import { planRun } from '../src/game/crypt-plan.js';
import {
  CHECKPOINT_KEY, CHECKPOINT_VERSION, clearCheckpoint, hasOutdatedCheckpoint, heroChoiceFromCheckpoint, readCheckpoint, storyFromCheckpoint, writeCheckpoint,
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
  seed: 7,
  difficulty: 'standard',
  bellRung: false,
  roomId: 'westGate',
  position: { x: -26, z: 9 },
  discoveredRooms: ['entrance', 'hub', 'westGate'],
  playerHp: 64,
  inventory: ['healingDraft', 'emberCharm', null, null, null, null],
  equippedSlot: 1,
  seals: { west: false, east: false },
  archiveKey: false,
  openedChests: ['hub-cache'],
  deadEnemies: ['westGate:0', 'westGate:1'],
  loot: [{ itemId: 'frostRune', x: -24, z: 8 }],
  gates: [{ corridorId: 'entry-corridor', wallRoomId: 'hub', visibleFrames: ['entrance', 'hub'] }],
};

test('round-trips a checkpoint and clears it', () => {
  const storage = memoryStorage();
  writeCheckpoint(storage, checkpoint);
  assert.deepEqual(readCheckpoint(storage, WORLD_DATA), { ...checkpoint, version: CHECKPOINT_VERSION });
  const withStats = { ...checkpoint, runStats: createRunTracker().snapshot(12.5) };
  writeCheckpoint(storage, withStats);
  assert.deepEqual(readCheckpoint(storage, WORLD_DATA), { ...withStats, version: CHECKPOINT_VERSION });
  const withHeroAndHeroic = {
    ...checkpoint, difficulty: 'heroic', heroId: 'beastmaster', signatureId: 'callThePack', learned: ['second_bite'], companions: ['wolf', 'bull'],
  };
  writeCheckpoint(storage, withHeroAndHeroic);
  assert.deepEqual(readCheckpoint(storage, WORLD_DATA), { ...withHeroAndHeroic, version: CHECKPOINT_VERSION });
  clearCheckpoint(storage);
  assert.equal(readCheckpoint(storage, WORLD_DATA), null);
});

test('discards checkpoints that do not match the current world', () => {
  const stale = [
    { ...checkpoint, version: CHECKPOINT_VERSION - 1 },
    { ...checkpoint, seed: undefined },
    { ...checkpoint, seed: 'crypt' },
    { ...checkpoint, bellRung: 'once' },
    { ...checkpoint, difficulty: undefined },
    { ...checkpoint, roomId: 'missingRoom' },
    { ...checkpoint, deadEnemies: ['missing-spawn'] },
    { ...checkpoint, openedChests: ['missing-chest'] },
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
    storage.setItem(CHECKPOINT_KEY, JSON.stringify({ ...value, version: value.version ?? CHECKPOINT_VERSION }));
    assert.equal(readCheckpoint(storage, WORLD_DATA), null, JSON.stringify(value).slice(0, 80));
  }
  const corrupt = memoryStorage();
  corrupt.setItem(CHECKPOINT_KEY, '{not json');
  assert.equal(readCheckpoint(corrupt, WORLD_DATA), null);
});

test('a run resumes where its story is, and never in the middle of nowhere', () => {
  const opened = ['hub-cache', 'warden-spoils'];
  const onTheShore = { ...checkpoint, chapter: 'shore', chartRead: true, roomId: 'shoreDunes', position: { x: -1, z: -220 }, openedChests: opened };
  const resumed = (value) => {
    const storage = memoryStorage();
    writeCheckpoint(storage, value);
    const saved = readCheckpoint(storage, WORLD_DATA);
    return saved && storyFromCheckpoint(saved);
  };
  assert.deepEqual(resumed(checkpoint), { chapter: 'crypt', chartRead: false, inTown: false }, 'saved before there was a shore');
  assert.deepEqual(resumed(onTheShore), { chapter: 'shore', chartRead: true, inTown: false });
  const inTown = { ...checkpoint, chapter: 'shore', inTown: true, openedChests: opened };
  assert.deepEqual(resumed(inTown), { chapter: 'shore', chartRead: false, inTown: true });
  const bothHalves = [...opened, 'captain-chest'];
  const overrun = { ...onTheShore, chapter: 'ravenrest', roomId: 'ravenGate', position: { x: 0, z: -360 }, openedChests: bothHalves };
  assert.deepEqual(resumed(overrun), { chapter: 'ravenrest', chartRead: true, inTown: false });
  const home = { ...onTheShore, chapter: 'home', inTown: true, openedChests: [...bothHalves, 'crown-rest'] };
  assert.deepEqual(resumed(home), { chapter: 'home', chartRead: true, inTown: true });
  for (const broken of [
    { ...checkpoint, chapter: 'moon' }, { ...checkpoint, chapter: 'shore' }, { ...checkpoint, inTown: true }, { ...checkpoint, chartRead: 'yes' },
    { ...onTheShore, chapter: 'crypt' }, { ...onTheShore, chartRead: false }, { ...onTheShore, openedChests: [] },
    { ...onTheShore, roomId: 'westGate', position: { x: -26, z: 9 } }, { ...home, inTown: false }, { ...home, openedChests: bothHalves },
    { ...overrun, inTown: true }, { ...overrun, openedChests: opened }, { ...overrun, roomId: 'shoreRoad', position: { x: -67, z: -296 } },
    { ...overrun, chapter: 'shore' },
  ]) assert.equal(resumed(broken), null, JSON.stringify(broken).slice(0, 90));
});

test('a run from the old crypt is noticed, and a broken save is not taken for one', () => {
  const storage = memoryStorage();
  assert.equal(hasOutdatedCheckpoint(storage), false);
  storage.setItem(CHECKPOINT_KEY, JSON.stringify({ ...checkpoint, version: 1 }));
  assert.equal(hasOutdatedCheckpoint(storage), true);
  writeCheckpoint(storage, checkpoint);
  assert.equal(hasOutdatedCheckpoint(storage), false);
  storage.setItem(CHECKPOINT_KEY, '{not json');
  assert.equal(hasOutdatedCheckpoint(storage), false);
});

test('a saved hero comes back with what the fallen enemies of that very crypt pay for', () => {
  const heroFor = (extra) => {
    const storage = memoryStorage();
    writeCheckpoint(storage, { ...checkpoint, ...extra });
    const { heroId, signatureId, learned } = heroChoiceFromCheckpoint(readCheckpoint(storage, WORLD_DATA), WORLD_DATA);
    return [heroId, signatureId, learned];
  };
  // Something removed later costs the choice, never the run.
  assert.deepEqual(heroFor({ heroId: 'mage', signatureId: 'gone', learned: ['gone'] }), ['mage', 'pyroclasm', []]);
  const fallen = (...rooms) => planRun(WORLD_DATA, checkpoint.seed)
    .filter(({ roomId, calledBy }) => rooms.includes(roomId) && !calledBy).map(({ id }) => id);
  const greedy = ['cleaving_edge', 'iron_skin', 'iron_skin', 'executioners_march', 'shield_wall', 'iron_skin', 'war_banner'];
  assert.deepEqual(heroFor({ heroId: 'knight', learned: greedy, deadEnemies: fallen('westGate') }), ['knight', 'whirlwind', greedy.slice(0, 4)]);
  assert.deepEqual(
    heroFor({ heroId: 'knight', learned: greedy, deadEnemies: fallen('westGate', 'slagPit') }),
    ['knight', 'whirlwind', greedy.slice(0, 5)],
    'a champion pays for one more',
  );
  // From before skills had levels, when the last one of a branch came sooner.
  assert.deepEqual(
    heroFor({ heroId: 'knight', learned: ['iron_skin', 'shield_wall', 'riposte', 'last_stand'], deadEnemies: fallen('westGate', 'westBurial', 'westOssuary') }),
    ['knight', 'whirlwind', ['iron_skin', 'shield_wall', 'riposte']],
  );
});

test('remembers the last hero with their own key 5 spell and skills, and clears retired builds', () => {
  const { heroes } = WORLD_DATA;
  const storage = memoryStorage();
  storage.setItem('forgotten-crypt:builds', '[]');
  assert.deepEqual(readHeroPrefs(storage, heroes), { heroId: 'knight', signatures: {}, learned: {} });
  assert.equal(storage.getItem('forgotten-crypt:builds'), null);

  const prefs = { heroId: 'mage', signatures: { mage: 'glacialNova' }, learned: { mage: ['shatter', 'blizzard'], knight: ['cleaving_edge'] } };
  writeHeroPrefs(storage, prefs);
  assert.deepEqual(readHeroPrefs(storage, heroes), prefs);

  storage.setItem(HERO_PREFS_KEY, JSON.stringify({ heroId: 'toString', signatures: { mage: 'gone' }, learned: 4 }));
  assert.deepEqual(readHeroPrefs(storage, heroes), { heroId: 'knight', signatures: {}, learned: {} });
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
