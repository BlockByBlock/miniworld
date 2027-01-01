import { strict as assert } from 'node:assert';
import test from 'node:test';

import { WORLD_DATA } from '../src/world-data.js';
import { createRunTracker } from '../src/run-tracker.js';
import { HERO_PREFS_KEY, readHeroPrefs, writeHeroPrefs } from '../src/hero-prefs.js';
import { planRun } from '../src/game/crypt-plan.js';
import { ULTIMATE_POINTS, pointsIn } from '../src/game/skill-tree.js';
import { MOST_DRAFTS } from '../src/game/gear.js';
import { sceneSave } from '../src/game/scenes.js';
import {
  CHECKPOINT_KEY, CHECKPOINT_VERSION, clearCheckpoint, hasLostSkills, hasOutdatedCheckpoint, heroChoiceFromCheckpoint, readCheckpoint, storyFromCheckpoint, writeCheckpoint,
} from '../src/save-game.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

// The Bell Keeper, and whoever the bell wakes after that.
const AT_THE_BELL = Array.from({ length: 11 }, (_, index) => `hub:${index}`);
const checkpoint = {
  seed: 7,
  difficulty: 'standard',
  roomId: 'westGate',
  position: { x: -26, z: 9 },
  discoveredRooms: ['entrance', 'hub', 'westGate'],
  playerHp: 64,
  gear: { weapon: { itemId: 'ossuaryEdge', value: 0.12 }, armour: null, relic: { itemId: 'emberCharm', value: 0.2 } },
  drafts: 3,
  seals: { west: false, east: false },
  archiveKey: false,
  openedChests: ['hub-cache'],
  deadEnemies: [...AT_THE_BELL, 'westGate:0', 'westGate:1'],
  loot: [{ itemId: 'frostRune', value: 0.25, x: -24, z: 8 }],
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
    ...checkpoint, difficulty: 'heroic', heroId: 'beastmaster', learned: ['second_wolf'], charge: 0.4,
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
    { ...checkpoint, charge: 'full' },
    { ...checkpoint, charge: 2 },
    { ...checkpoint, difficulty: undefined },
    { ...checkpoint, roomId: 'missingRoom' },
    { ...checkpoint, deadEnemies: ['missing-spawn'] },
    { ...checkpoint, openedChests: ['missing-chest'] },
    { ...checkpoint, drafts: MOST_DRAFTS + 1 },
    { ...checkpoint, gear: undefined },
    { ...checkpoint, gear: { ...checkpoint.gear, armour: checkpoint.gear.relic } },
    { ...checkpoint, gear: { ...checkpoint.gear, relic: { itemId: 'emberCharm' } } },
    { ...checkpoint, gear: { ...checkpoint.gear, weapon: { itemId: 'ossuaryEdge', value: -0.1 } } },
    { ...checkpoint, gear: { ...checkpoint.gear, armour: { itemId: 'burialShroud', value: 1 } } },
    { ...checkpoint, gear: { ...checkpoint.gear, relic: { itemId: 'frostRune', value: 1.5 } } },
    { ...checkpoint, loot: [{ itemId: 'frostRune', x: -24, z: 8 }] },
    { ...checkpoint, loot: [{ itemId: 'burialShroud', value: 1.2, x: -24, z: 8 }] },
    { ...checkpoint, position: { x: 0, z: 9 } },
    { ...checkpoint, playerHp: 0 },
    { ...checkpoint, difficulty: 'nightmare' },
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
  const inTown = { ...checkpoint, chapter: 'shore', inTown: true, openedChests: opened, roomId: 'forestRoad', position: { x: -9, z: -172 } };
  assert.deepEqual(resumed(inTown), { chapter: 'shore', chartRead: false, inTown: true });
  const bothHalves = [...opened, 'captain-chest'];
  const overrun = { ...onTheShore, chapter: 'ravenrest', roomId: 'ravenGate', position: { x: 0, z: -360 }, openedChests: bothHalves };
  assert.deepEqual(resumed(overrun), { chapter: 'ravenrest', chartRead: true, inTown: false });
  const home = { ...onTheShore, chapter: 'home', inTown: true, openedChests: [...bothHalves, 'crown-rest'], roomId: 'ravenSquare', position: { x: 0, z: -432.4 } };
  assert.deepEqual(resumed(home), { chapter: 'home', chartRead: true, inTown: true });
  for (const broken of [
    { ...checkpoint, chapter: 'moon' }, { ...checkpoint, chapter: 'shore' }, { ...checkpoint, inTown: true }, { ...checkpoint, chartRead: 'yes' },
    { ...onTheShore, chapter: 'crypt' }, { ...onTheShore, chartRead: false }, { ...onTheShore, openedChests: [] },
    { ...onTheShore, roomId: 'westGate', position: { x: -26, z: 9 } }, { ...home, inTown: false }, { ...home, openedChests: bothHalves },
    { ...overrun, inTown: true }, { ...overrun, openedChests: opened }, { ...overrun, roomId: 'shoreRoad', position: { x: -67, z: -296 } },
    { ...overrun, chapter: 'shore' }, { ...home, chartRead: false }, { ...home, roomId: 'shoreRoad', position: { x: -67, z: -296 } },
    { ...inTown, roomId: 'westGate', position: { x: -26, z: 9 } },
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

test('a run from before the Bell Keeper has the first skill points too, unless the lesson is still to come', () => {
  const read = (extra) => {
    const storage = memoryStorage();
    writeCheckpoint(storage, { ...checkpoint, ...extra });
    return readCheckpoint(storage, WORLD_DATA);
  };
  assert.deepEqual(read({ deadEnemies: ['westGate:0'] }).deadEnemies, ['westGate:0', ...AT_THE_BELL], 'nobody waits behind the hero');
  assert.deepEqual(read({}).deadEnemies, checkpoint.deadEnemies, 'and nobody falls twice');
  const inHub = { roomId: 'hub', position: { x: 0, z: 16 }, discoveredRooms: ['entrance', 'hub'], deadEnemies: [] };
  assert.deepEqual(read(inHub).deadEnemies, [], 'the Bell Keeper still stands there');
  assert.deepEqual(read({ ...inHub, deadEnemies: ['hub:0'] }).deadEnemies, ['hub:0'], 'or not any more');
});

test('a saved hero comes back with what the fallen enemies of that very crypt pay for', () => {
  const heroFor = (extra) => {
    const storage = memoryStorage();
    writeCheckpoint(storage, { ...checkpoint, ...extra });
    const { heroId, learned } = heroChoiceFromCheckpoint(readCheckpoint(storage, WORLD_DATA), WORLD_DATA);
    return [heroId, learned];
  };
  // Something removed later costs the choice, never the run.
  assert.deepEqual(heroFor({ heroId: 'mage', learned: ['gone'] }), ['mage', []]);
  const fallen = (...rooms) => planRun(WORLD_DATA, checkpoint.seed)
    .filter(({ roomId, calledBy }) => rooms.includes(roomId) && !calledBy).map(({ id }) => id);
  const greedy = [
    'stun_ray', 'stun_ray', 'second_wolf', 'up_again', 'never_enough', 'dolphin_dive', 'overload',
  ];
  assert.deepEqual(heroFor({ heroId: 'beastmaster', learned: greedy, deadEnemies: fallen('westGate') }), ['beastmaster', greedy.slice(0, 6)]);
  assert.deepEqual(
    heroFor({ heroId: 'beastmaster', learned: greedy, deadEnemies: fallen('westGate', 'slagPit') }),
    ['beastmaster', greedy],
    'a champion pays for one more',
  );
  // From before a skill had versions, and when it stood in another row.
  assert.deepEqual(
    heroFor({
      heroId: 'beastmaster', signatureId: 'stampede', bellRung: true, learned: ['second_bite', 'poison_bolts', 'stun_ray', 'stun_ray', 'stun_ray', 'ray_guard', 'headshot'],
      deadEnemies: fallen('westGate', 'westBurial', 'westOssuary'),
    }),
    ['beastmaster', ['stun_ray', 'stun_ray', 'headshot']],
  );
});

test('a saved ultimate comes back, unless it is unknown or came too soon', () => {
  const save = sceneSave('wardenKeep', { heroId: 'mage' });
  assert.equal(save.ultimateId, 'skyFalls');
  assert.equal(heroChoiceFromCheckpoint(save, WORLD_DATA).ultimateId, 'skyFalls');
  for (const change of [{ ultimateId: undefined }, { ultimateId: 'angel' }, { deadEnemies: [] }]) {
    assert.equal(heroChoiceFromCheckpoint({ ...save, ...change }, WORLD_DATA).ultimateId, null);
  }
});

test('a run remembers at which level an egg hatched', () => {
  const save = sceneSave('wardenKeep', { heroId: 'druid', branch: 'Predator' });
  const hatchedAt = (change) => heroChoiceFromCheckpoint({ ...save, ...change }, WORLD_DATA).hatchedAt;
  assert.ok(save.learned.filter((entry) => entry === 'raptor').length >= 16);
  assert.equal(hasLostSkills(save, WORLD_DATA), false, 'the points in an animal are not lost');
  assert.deepEqual([hatchedAt({ hatchedAt: 9 }), hatchedAt({ hatchedAt: undefined }), hatchedAt({ hatchedAt: 'x' })], [9, 0, 0], 'older runs have waited long enough');
  assert.equal(hatchedAt({ hatchedAt: 9, learned: ['wolf', 'raptor'] }), null);
  assert.equal(heroChoiceFromCheckpoint({ ...save, hatchedAt: undefined, ultimateId: 'trex' }, WORLD_DATA).ultimateId, 'trex');
});

test('a Druid who had grown a thick skin, or was evergreen, has the points back', () => {
  const save = { ...sceneSave('wardenKeep', { heroId: 'druid', branch: 'Predator' }), learned: ['quick_change', 'thick_skinned', 'thick_skinned', 'thick_skinned.second_hide', 'parting_roots'] };
  assert.equal(hasLostSkills(save, WORLD_DATA), true);
  assert.deepEqual(heroChoiceFromCheckpoint(save, WORLD_DATA).learned, ['quick_change', 'parting_roots']);
  const deep = ['quick_change', 'quick_change', 'parting_roots', 'parting_roots', 'held_tight', 'held_tight', 'in_bloom'];
  const evergreen = { ...save, learned: [...deep, 'evergreen', 'evergreen', 'evergreen.old_growth'] };
  assert.equal(hasLostSkills(evergreen, WORLD_DATA), true);
  assert.deepEqual(heroChoiceFromCheckpoint(evergreen, WORLD_DATA).learned, deep);
});

test('a run with skills of the Stormhawk goes on, and has their points back', () => {
  const storage = memoryStorage();
  const flock = ['hungry_hawk', 'hungry_hawk', 'hungry_hawk.shared_catch', 'marked_prey', 'thunder', 'thunder', 'great_tornado'];
  const save = sceneSave('wardenKeep', { heroId: 'beastmaster' });
  writeCheckpoint(storage, { ...save, learned: [...flock, 'second_wolf'], ultimateId: 'eyeOfTheStorm' });
  const read = readCheckpoint(storage, WORLD_DATA);
  assert.deepEqual([read.roomId, read.deadEnemies], [save.roomId, save.deadEnemies]);
  assert.equal(hasLostSkills(read, WORLD_DATA), true, 'and is told so');
  assert.equal(hasLostSkills({ ...read, learned: ['second_wolf', 'stun_ray.wall_to_wall'] }, WORLD_DATA), false);
  const { heroId, learned, ultimateId } = heroChoiceFromCheckpoint(read, WORLD_DATA);
  assert.deepEqual([heroId, learned, ultimateId], ['beastmaster', ['second_wolf'], null], 'and the ultimate can be picked again');
  // The skills that the last hero had are only a suggestion for the next one.
  storage.setItem('forgotten-crypt:hero', JSON.stringify({ heroId: 'beastmaster', learned: { beastmaster: [...flock, 'headshot'] } }));
  assert.deepEqual(readHeroPrefs(storage, WORLD_DATA.heroes).learned.beastmaster ?? [], ['headshot']);
});

test('a run with the old skills of Frost goes on, and has their points back', () => {
  const storage = memoryStorage();
  const kept = ['ring_of_ice', 'ring_of_ice', 'ring_of_ice.never_alone', 'frostbite', 'frostbite'];
  const gone = ['frostbite.numb_hands', 'cracks', 'cracks', 'cracks.hailstorm', 'colder', 'ice_golem.two_golems', 'block_of_ice'];
  const save = sceneSave('wardenKeep', { heroId: 'mage' });
  writeCheckpoint(storage, { ...save, learned: [...kept, ...gone], ultimateId: 'endlessWinter' });
  const read = readCheckpoint(storage, WORLD_DATA);
  assert.equal(hasLostSkills(read, WORLD_DATA), true, 'and is told so');
  const { heroId, learned, ultimateId } = heroChoiceFromCheckpoint(read, WORLD_DATA);
  assert.deepEqual([heroId, learned], ['mage', kept]);
  assert.equal(ultimateId, pointsIn(WORLD_DATA.heroes.roster.mage.tree[1], kept) >= ULTIMATE_POINTS ? 'endlessWinter' : null);
});

test('a run with the old skills of Time and Fire goes on, and has their points back', () => {
  const save = sceneSave('wardenKeep', { heroId: 'mage' });
  const kept = ['echo', 'echo', 'undo', 'borrowed_time', 'borrowed_time', 'borrowed_time.never_wait', 'too_hot', 'too_hot'];
  const gone = ['fast_forward', 'fast_forward', 'fast_forward.double_time', 'try_again', 'try_again.and_again', 'too_hot.stay_away'];
  const old = { ...save, learned: [...kept, ...gone] };
  assert.equal(hasLostSkills(old, WORLD_DATA), true, 'and is told so');
  assert.equal(hasLostSkills({ ...save, learned: kept }, WORLD_DATA), false);
  assert.deepEqual(heroChoiceFromCheckpoint(old, WORLD_DATA).learned, kept);
});

test('a run with the boulders of an older Earthshaker goes on, and has their points back', () => {
  const storage = memoryStorage();
  const kept = ['rock_hard', 'rock_hard', 'skull_bash', 'boulder', 'boulder', 'boulder.fire_rock'];
  const save = sceneSave('wardenKeep', { heroId: 'berserker' });
  writeCheckpoint(storage, { ...save, learned: [...kept, 'two_boulders', 'two_boulders', 'two_boulders.quarry', 'second_jump'] });
  const read = readCheckpoint(storage, WORLD_DATA);
  assert.deepEqual([read.roomId, hasLostSkills(read, WORLD_DATA)], [save.roomId, true]);
  assert.deepEqual(heroChoiceFromCheckpoint(read, WORLD_DATA).learned, [...kept, 'second_jump']);
  assert.equal(hasLostSkills({ ...read, learned: kept }, WORLD_DATA), false, 'a boulder alone is still there');
  storage.setItem('forgotten-crypt:hero', JSON.stringify({ heroId: 'berserker', learned: { berserker: [...kept, 'two_boulders'] } }));
  assert.deepEqual(readHeroPrefs(storage, WORLD_DATA.heroes).learned.berserker, kept);
});

test('relics that do something new since a run was saved are as strong as a new one can be', () => {
  // What they were worth at most before, and a good one of today.
  const before = { winterPhial: 2.2, broodFang: 0.3, gulperGullet: 2.8, barnacleShell: 0.36 };
  const today = { winterPhial: 0.28, broodFang: 0.03, gulperGullet: 0.3, barnacleShell: 2.4 };
  const resume = (itemId, value) => {
    const storage = memoryStorage();
    const relic = { itemId, value };
    writeCheckpoint(storage, { ...checkpoint, gear: { ...checkpoint.gear, relic }, loot: [...checkpoint.loot, { ...relic, x: -25, z: 8 }] });
    return readCheckpoint(storage, WORLD_DATA);
  };
  for (const itemId of Object.keys(before)) {
    const { min, max } = WORLD_DATA.items[itemId];
    const old = resume(itemId, before[itemId]);
    for (const { value } of [old.gear.relic, old.loot[1]]) assert.ok(value >= min && value <= max, `${itemId}: ${value}`);
    assert.deepEqual([old.gear.weapon, old.loot[0], old.loot[1].x], [checkpoint.gear.weapon, checkpoint.loot[0], -25], 'and nothing else changes');
    const { gear, loot } = resume(itemId, today[itemId]);
    assert.deepEqual([gear.relic.value, loot[1].value], [today[itemId], today[itemId]]);
  }
});

test('remembers the last hero and the skills of each, and clears retired builds', () => {
  const { heroes } = WORLD_DATA;
  const storage = memoryStorage();
  storage.setItem('forgotten-crypt:builds', '[]');
  assert.deepEqual(readHeroPrefs(storage, heroes), { heroId: 'knight', learned: {} });
  assert.equal(storage.getItem('forgotten-crypt:builds'), null);

  const prefs = { heroId: 'mage', learned: { mage: ['ring_of_ice', 'ring_of_ice', 'ring_of_ice.never_alone'], knight: ['parry'] } };
  writeHeroPrefs(storage, prefs);
  assert.deepEqual(readHeroPrefs(storage, heroes), prefs);

  storage.setItem(HERO_PREFS_KEY, JSON.stringify({ heroId: 'toString', signatures: { mage: 'gone' }, learned: 4 }));
  assert.deepEqual(readHeroPrefs(storage, heroes), { heroId: 'knight', learned: {} });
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
