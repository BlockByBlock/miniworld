import { strict as assert } from 'node:assert';
import test from 'node:test';

import { createGameCore } from '../src/game/game-core.js';
import { fight, runDelve } from '../src/game/delve-route.js';
import { MOST_DRAFTS } from '../src/game/gear.js';
import { growthAt, resolveKit } from '../src/game/heroes.js';
import { ULTIMATE_LEVEL, progressOf } from '../src/game/skill-tree.js';
import { INTERACT_RADII, isTaleOpen, nextLesson, whoAnswers } from '../src/game/world-rules.js';
import { loadWorldData, WORLD_DATA } from '../src/world-data.js';

function freshCore() {
  const core = createGameCore();
  core.startNewGame();
  return core;
}

function talkToHunter(core) {
  assert.equal(core.talkTo('Hunter').reason, 'out-of-range', 'nobody starts right in front of the trail');
  core.moveTo(0, 9);
  assert.equal(core.talkTo('Hunter').ok, true);
}

function enterDungeon(core) {
  // Semantic path from New Game into the crypt, no keyboard/mouse involved.
  talkToHunter(core);
  core.tick(1.0);
  assert.equal(core.describe().mode, 'dungeon');
}

// Through the first gate, into the Bell Hub, with the lesson at the bell already learned.
function enterHub(core) {
  enterDungeon(core);
  core.openGate('entry-corridor');
  core.moveTo(0, 12.5);
  core.clearRoom('hub');
}

// Into the first room of the western wing, with everyone in it still standing.
function enterBurialHall(core, x = -26) {
  enterDungeon(core);
  core.openGate('entry-corridor');
  core.moveTo(0, 14);
  core.clearRoom('hub');
  core.openGate('west-corridor');
  assert.equal(core.moveTo(x, 9).ok, true);
  assert.equal(core.describe().room, 'westGate');
}

const guardiansIn = (core, roomId) => core.describe().enemies
  .filter((enemy) => enemy.roomId === roomId && !enemy.dead && !enemy.calledBy);

// Something on the floor.
const lying = (itemId, value, x, z, discarded = false) => ({
  id: `test-${itemId}`, itemId, value, x, z, collected: false, discarded,
});

// Puts the hero somewhere at once, for tests about one place.
function placeIn(core, roomId, x, z, changes = {}) {
  const checkpoint = core.saveCheckpoint();
  Object.assign(checkpoint.state, {
    mode: 'dungeon', playerX: x, playerZ: z, currentRoomId: roomId, currentZoneId: roomId, visibleZoneIds: [roomId], ...changes,
  });
  core.loadCheckpoint(checkpoint);
}

function claimSeal(core, branch) {
  placeIn(core, `${branch}Court`, branch === 'west' ? -26 : 28, -14.4);
  for (const { id } of WORLD_DATA.map.rooms.filter((room) => room.branch === branch)) core.clearRoom(id);
  assert.equal(core.interact().chestId, `${branch}-seal`);
}

test('a new game starts in town with full health and empty packs', () => {
  const core = freshCore();
  const view = core.describe();
  assert.equal(view.mode, 'town');
  assert.equal(view.player.hp, view.player.maxHp);
  assert.deepEqual([view.player.gear, view.player.drafts], [{ weapon: null, armour: null, relic: null }, 0]);
  assert.deepEqual(view.objectives, {
    westSeal: false,
    eastSeal: false,
    archiveKey: false,
    wardenSpoilsOpened: false,
    captainChestOpened: false,
    complete: false,
  });
});

test('retrying the hunter interaction preserves the pending departure', () => {
  const core = freshCore();
  talkToHunter(core);
  core.tick(0.8);
  assert.equal(core.describe().mode, 'town');
  assert.equal(core.talkTo('Hunter').reason, 'trail-pending');
  core.tick(0.1);
  assert.equal(core.describe().mode, 'dungeon');
  assert.equal(core.getEvents().filter(({ type }) => type === 'trail-offered').length, 1);
});

test('movement in town stops at the trail teleport', () => {
  const core = freshCore();
  core.moveTo(0, 12);
  assert.deepEqual(core.describe().discoveredRooms, ['entrance']);
  core.talkTo('Hunter');
  assert.equal(core.moveTo(7, 12).reason, 'scene-changed');
  const view = core.describe();
  assert.equal(view.room, 'entrance');
  assert.deepEqual([view.player.x, view.player.z], [0, 26.8]);
});

test('Rowan answers before anyone who happens to stand closer', () => {
  const [rowan, elin, vale] = [{ role: 'Hunter', x: 2 }, { role: 'Town guard', x: 1 }, { role: 'Artificer', x: 0.5 }];
  const ask = (npcs, from = 0) => whoAnswers(npcs, ({ x }) => Math.abs(x - from))?.role;
  assert.equal(ask([elin, rowan, vale]), 'Hunter');
  assert.equal(ask([elin, vale]), 'Artificer');
  assert.equal(ask([elin, rowan], -0.8), 'Town guard', 'Rowan is out of reach');
  assert.equal(ask([elin, rowan], 9), undefined);
});

test('evaluateChestBlock wards every kind on its resolved guardian count', async () => {
  const { evaluateChestBlock } = await import('../src/game/world-rules.js');
  const chest = (kind, branch = null) => ({ kind, branch, roomId: 'hub', opened: false });
  // Each kind must block while its warding population stands.
  for (const kind of ['seal', 'archive', 'final', 'cache']) {
    const input = {
      chest: chest(kind, 'west'),
      enemies: [{ roomId: 'hub', profileKey: 'guard', dead: false }],
      roomBranch: { hub: kind === 'archive' ? 'north' : 'west' },
    };
    assert.match(
      evaluateChestBlock(input),
      /warded|sealed|bound|Clear this chamber/,
      `${kind} must stay blocked with guardians alive`,
    );
    input.enemies[0].dead = true;
    assert.equal(evaluateChestBlock(input), '');
  }
});

test('gates refuse to open while their room holds living guardians', () => {
  const core = freshCore();
  enterDungeon(core);
  // entry-corridor opens from entrance, which has no spawns.
  assert.equal(core.openGate('entry-corridor').ok, true);
  assert.equal(core.moveTo(0, 14).ok, true);
  assert.match(core.openGate('west-corridor').reason, /sealed by 11 remaining guardians/, 'the Bell Keeper, and whoever the bell wakes');
  core.clearRoom('hub');
  assert.equal(core.openGate('west-corridor').ok, true);
  assert.equal(core.moveTo(-26, 9).ok, true);
  const guardians = guardiansIn(core, 'westGate').length;
  assert.ok(guardians > 3);
  const blocked = core.openGate('west-deep-corridor');
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, new RegExp(`sealed by ${guardians} remaining guardians`));
  core.clearRoom('westGate');
  assert.equal(core.openGate('west-deep-corridor').ok, true);
});

test('closed gates block headless traversal until opened', () => {
  const core = freshCore();
  enterDungeon(core);
  // Straight shot at the warden keep with every gate still closed.
  const { elapsed } = core.describe();
  const outcome = core.moveTo(0, -47.5);
  assert.equal(outcome.reason, 'unreachable');
  assert.ok(core.describe().elapsed - elapsed < 3);
  assert.equal(core.describe().room, 'entrance');
  // Opening the first gate is what unlocks progression.
  assert.equal(core.openGate('entry-corridor').ok, true);
  assert.equal(core.moveTo(0, 12.5).ok, true);
  assert.equal(core.describe().room, 'hub');
});

test('an extended corridor keeps its return gate on the adjoining wall', () => {
  const raw = structuredClone(WORLD_DATA.raw);
  raw.corridors.find(({ id }) => id === 'entry-corridor').bounds.minZ = -2.5;
  const core = createGameCore({ worldData: loadWorldData(raw) });
  enterDungeon(core);

  assert.equal(core.moveTo(0, 21.4).ok, true);
  assert.equal(core.interact().corridorId, 'entry-corridor');
  assert.equal(core.moveTo(0, 16.7).ok, true);
  assert.equal(core.describe().room, 'hub');
  core.clearRoom('hub');
  assert.equal(core.interact().corridorId, 'entry-corridor');
  assert.equal(core.moveTo(0, 22).ok, true);
  assert.equal(core.describe().room, 'entrance');
});

test('switching gates reveals only the chosen room and closes after full entry', () => {
  const core = freshCore();
  enterDungeon(core);
  assert.equal(core.openGate('entry-corridor').ok, true);
  assert.equal(core.moveTo(0, 12.5).ok, true);
  core.clearRoom('hub');
  assert.equal(core.openGate('west-corridor').ok, true);
  assert.equal(core.openGate('east-corridor').ok, true);

  const view = core.describe();
  assert.equal(view.gates.find((gate) => gate.corridorId === 'west-corridor').open, false);
  assert.ok(view.visibleZoneIds.includes('eastGate'));
  assert.ok(!view.visibleZoneIds.includes('westGate'));

  assert.equal(core.moveTo(16, 8).ok, true);
  assert.equal(core.openGate('west-corridor').code, 'crossing');
  assert.equal(core.moveTo(18.6, 9).ok, true);
  assert.equal(core.describe().room, 'hub');
  assert.equal(core.describe().gates.find((gate) => gate.corridorId === 'east-corridor').open, true);
  // The player can move alongside the destination wall beyond the corridor's edge.
  assert.equal(core.moveTo(18.99, 8).ok, true);
  assert.equal(core.moveTo(core.describe().player.x, 14.1).ok, true);
  assert.equal(core.describe().room, 'hub');
  assert.equal(core.openGate('west-corridor').code, 'crossing');
  assert.equal(core.moveTo(20, 14.1).ok, true);
  assert.equal(core.describe().room, 'eastGate');
  assert.equal(core.describe().gates.some((gate) => gate.open), false);
});

test('the way out of the Archive needs its key', () => {
  const core = freshCore();
  placeIn(core, 'northLibrary', -21, -36);
  assert.equal(core.openGate('echo-corridor').code, 'warded');
  core.clearRoom('northLibrary');
  assert.equal(core.openGate('echo-corridor').code, 'archive-key');
  core.moveTo(-27, -36);
  assert.equal(core.interact().chestId, 'archive-key');
  assert.equal(core.describe().archiveKey, true);
  assert.equal(core.openGate('echo-corridor').ok, true);
});

test('the north gate requires both seals and can be reached through interact', () => {
  const core = freshCore();
  enterHub(core);
  assert.equal(core.moveTo(4.3, -14).reason, 'unreachable');
  assert.equal(core.describe().room, 'hub');
  const start = core.saveCheckpoint();
  for (const [first, second] of [['west', 'east'], ['east', 'west']]) {
    core.loadCheckpoint(start);
    claimSeal(core, first);
    placeIn(core, 'hub', 0, -3.8);
    assert.equal(core.interact().code, 'both-seals');
    claimSeal(core, second);
    placeIn(core, 'hub', 0, -3.8);
    assert.equal(core.interact().corridorId, 'north-corridor');
  }
});

test('a wing leads back to the hub through a gate that opens only from its far end', () => {
  const core = freshCore();
  placeIn(core, 'hub', -9, -3);
  core.clearRoom('hub');
  assert.equal(core.openGate('west-return').code, 'other-side');

  placeIn(core, 'westCourt', -21, -3);
  assert.equal(core.openGate('west-return').code, 'warded');
  for (const roomId of ['westGate', 'westBurial', 'westOssuary', 'westCourt']) core.clearRoom(roomId);
  assert.equal(core.openGate('west-return').code, 'west-seal', 'nobody leaves the seal behind');
  core.moveTo(-26, -14.4);
  assert.equal(core.interact().chestId, 'west-seal');
  core.moveTo(-21, -3);
  assert.equal(core.openGate('west-return').ok, true);
  core.moveTo(-9, -3);
  assert.equal(core.describe().room, 'hub');
  assert.equal(core.openGate('west-return').ok, true, 'from now on it works both ways');
});

test('enemies grow with the hero, but only when the hero walks in', () => {
  const core = freshCore();
  const healthIn = (roomId) => core.describe().enemies.filter((enemy) => enemy.roomId === roomId).map(({ maxHp }) => maxHp);
  const [guards, last] = ['eastGate', 'ravenSquare'].map(healthIn);
  claimSeal(core, 'west');
  assert.ok(core.describe().hero.level >= 5);
  assert.deepEqual(healthIn('eastGate'), guards, 'not before the hero has moved on');
  core.moveTo(-21, -3);
  core.openGate('west-return');
  core.moveTo(-9, -3);
  assert.ok(healthIn('eastGate').every((maxHp, index) => maxHp > guards[index] * 1.3));
  assert.ok(guardiansIn(core, 'eastGate').every(({ hp, maxHp }) => hp === maxHp));
  assert.deepEqual(healthIn('ravenSquare'), last, 'the last fight is always the same');
  const saved = core.saveCheckpoint();
  core.loadCheckpoint(saved);
  assert.deepEqual(core.saveCheckpoint(), saved);
});

test('the stairs to the forest open with the Warden\'s spoils, and lead both ways', () => {
  const core = freshCore();
  placeIn(core, 'wardenKeep', 0, -66.6);
  assert.match(core.interact().reason, /guardians/);
  core.clearRoom('wardenKeep');
  assert.match(core.interact().reason, /spoils/);
  core.moveTo(-6, -65.8);
  assert.equal(core.interact().chestId, 'warden-spoils');
  core.moveTo(0, -66.6);
  assert.equal(core.interact().passageId, 'keep-stairs');
  assert.equal(core.describe().room, 'forestEdge');
  assert.equal(core.moveTo(0, -60).reason, 'unreachable', 'nobody walks from one to the other');
  // Something dropped next to the stairs can still be picked up, and an open gate
  // does not stay open behind whoever leaves by them.
  assert.equal(core.openGate('trail-glade').ok, true);
  core.moveTo(0, -105);
  assert.equal(core.interact().passageId, 'forest-stairs');
  assert.equal(core.describe().room, 'wardenKeep');
  assert.deepEqual(core.describe().gates.filter(({ open }) => open), []);
  assert.deepEqual(core.describe().visibleZoneIds?.filter((id) => /^(forest|trail)/.test(id)) ?? [], []);
  assert.equal(core.loadCheckpoint(core.saveCheckpoint()).ok, true);
});

test('stairs that are still closed leave what lies in front of them within reach', () => {
  const core = freshCore();
  placeIn(core, 'wardenKeep', 0, -66.6, {
    gear: { weapon: null, armour: null, relic: { itemId: 'frostRune', value: 0.2 } },
    loot: [lying('emberCharm', 0.2, 0, -66.6, true)],
  });
  assert.equal(core.interact().itemId, 'emberCharm');
});

test('a checkpoint that is refused leaves the run as it was', () => {
  const core = freshCore();
  const broken = core.saveCheckpoint();
  Object.assign(broken.state, { seed: 99, playerHp: -5 });
  assert.throws(() => core.loadCheckpoint(broken));
  core.startNewGame();
  assert.equal(core.saveCheckpoint().state.seed, 1);
});

test('the bell takes every skill back, as often as anyone likes, and the points stay', () => {
  const core = freshCore();
  enterBurialHall(core);
  assert.equal(core.ringBell().ok, false, 'the bell hangs in the hub');
  core.clearRoom('westGate');
  for (const skillId of ['parry', 'parry', 'three_stabs']) assert.equal(core.learnSkill(skillId).ok, true);
  assert.equal(core.takeBackSkill('parry').reason, 'settled', 'a choice stands on the way');
  const { points } = core.describe().hero;
  core.openGate('west-corridor');
  core.moveTo(-3, 8);
  core.moveTo(0, 4.4);
  assert.equal(core.ringBell().ok, true);
  const { hero, player } = core.describe();
  assert.deepEqual([hero.learned, hero.points, hero.pointsLeft], [[], points, points]);
  const { maxHp } = WORLD_DATA.heroes.roster.knight;
  assert.equal(player.maxHp, Math.round(maxHp * growthAt(WORLD_DATA.heroes, hero.level).vitality));
  assert.match(core.ringBell().reason, /no skills to give back/);
  assert.equal(core.learnSkill('three_stabs').ok, true);
  assert.equal(core.ringBell().ok, true, 'again');
});

test('seal chests stay warded until their whole wing is cleared, champions aside', () => {
  const core = freshCore();
  placeIn(core, 'westCourt', -26, -14.4);
  const wing = ['westGate', 'westBurial', 'westOssuary', 'westCourt'];
  for (const roomId of wing) {
    assert.match(core.interact().reason, /western seal remains warded/);
    core.clearRoom(roomId);
  }
  assert.equal(guardiansIn(core, 'slagPit').length, 1, 'the champion still stands');
  const outcome = core.interact();
  assert.equal(outcome.ok, true);
  assert.equal(outcome.kind, 'chest');
  assert.equal(core.describe().seals.west, true);
  assert.ok(core.getEvents().some((event) => event.type === 'chest-opened' && event.chestId === 'west-seal'));
});

test('checkpoints restore an identical mid-run state', () => {
  const core = freshCore();
  enterHub(core);
  core.openGate('west-corridor');
  core.moveTo(-26, 9);
  const checkpoint = core.saveCheckpoint();

  const restored = freshCore();
  const before = restored.saveCheckpoint();
  assert.throws(() => restored.loadCheckpoint({ state: checkpoint.state, events: [() => {}] }));
  assert.deepEqual(restored.saveCheckpoint(), before);
  assert.throws(() => restored.loadCheckpoint({ state: checkpoint.state, events: {} }), /Invalid checkpoint/);
  assert.throws(() => restored.loadCheckpoint({ state: { mode: 'dungeon' } }), /Invalid checkpoint/);
  assert.throws(() => restored.loadCheckpoint({
    ...checkpoint, state: { ...checkpoint.state, actionCooldowns: 42 },
  }), /Invalid checkpoint/);
  assert.deepEqual(restored.saveCheckpoint(), before);
  restored.loadCheckpoint(checkpoint);

  assert.deepEqual(restored.describe(), core.describe());
  // The restored run continues exactly where the original left off.
  core.clearRoom('westGate');
  restored.clearRoom('westGate');
  assert.equal(restored.openGate('west-deep-corridor').ok, true);
});

test('full delve: New Game to victory via the shared delve route', async () => {
  const core = freshCore();
  const roadsHome = {};
  runDelve(core, {
    onStep({ corridorId, roomId }) {
      if (corridorId === 'trail-home') roadsHome.crypt = core.saveCheckpoint();
      if (corridorId === 'coast-road') roadsHome.shore = core.saveCheckpoint();
      if (roomId === 'ravenSquare') roadsHome.ravenrest = core.saveCheckpoint();
    },
  });

  const view = core.describe();
  assert.deepEqual([view.finished, view.mode, view.chapter], [true, 'town', 'home'], 'the run ends in the village');
  assert.equal(view.objectives.complete, true);
  assert.equal(view.seals.west, true);
  assert.equal(view.seals.east, true);
  assert.equal(view.archiveKey, true);
  assert.deepEqual(guardiansIn(core, 'westGate'), []);
  assert.deepEqual(
    view.enemies.filter(({ dead, calledBy }) => !dead && !calledBy).map(({ profileKey }) => profileKey),
    ['slagGolem', 'greedmaw', 'broodmother', 'oldBarnacle', 'powderBram', 'lanternWidow'],
    'champions may be left alone',
  );
  assert.ok(core.getEvents().some((event) => event.type === 'run-finished' && event.success));
  const completed = core.saveCheckpoint();

  const wayHome = {
    crypt: { next: ['town', 'shore'], steps: [[6, -172], [-5, -174.4]], last: [-11, -169.8] },
    // The dead are in the village, so there is no stop in it.
    shore: { next: ['dungeon', 'ravenrest'], steps: [[-55, -296], [-63, -298.4]], last: [-70, -293.8] },
  };
  const setOut = (journey, change = () => {}) => {
    const checkpoint = structuredClone(roadsHome[journey]);
    change(checkpoint.state);
    // How many have fallen says how strong the hero is.
    const { state } = checkpoint;
    const { level } = progressOf(state.enemies, WORLD_DATA, state.difficulty);
    state.playerMaxHp = resolveKit(WORLD_DATA.heroes, { ...state, level }).maxHp;
    state.playerHp = Math.min(state.playerHp, state.playerMaxHp);
    core.loadCheckpoint(checkpoint);
    for (const [x, z] of wayHome[journey].steps) assert.equal(core.moveTo(x, z).ok, true);
    assert.equal(core.describe().chapter, journey);
    core.moveTo(...wayHome[journey].last);
    const { mode, chapter, finished } = core.describe();
    return [mode, chapter, finished];
  };
  for (const [journey, { next }] of Object.entries(wayHome)) {
    assert.deepEqual(setOut(journey), [...next, false], 'crossing the exit en route leads on');
    const { player } = core.describe();
    assert.equal(player.hp, player.maxHp, 'a rest heals everything');
  }

  // The stop in the village is for thinking again.
  setOut('crypt', (state) => { state.combat.charge = 0.7; });
  const { hero, effects } = core.describe();
  assert.equal(effects.charge, 0.7, 'what a hero gathered stays with them');
  const [first] = hero.learned;
  assert.equal(core.takeBackSkill(first).ok, true);
  assert.ok(core.describe().hero.pointsLeft > hero.pointsLeft && core.describe().hero.learned.length < hero.learned.length);
  assert.equal(core.takeBackSkill('nonsense').reason, 'not-learned');

  const allDead = (state) => { for (const enemy of state.enemies) enemy.dead = true; };
  const reopen = (state, id) => { state.chests.find((chest) => chest.id === id).opened = false; };
  const stir = (roomId) => (state) => {
    Object.assign(state.enemies.find((enemy) => enemy.roomId === roomId), { dead: false, hp: 1 });
    // Whoever is alive has taught nothing yet.
    state.learned = state.learned.slice(0, -2);
  };
  for (const [journey, missing, change] of [
    ['crypt', 'the west seal', (state) => { state.seals.west = false; allDead(state); }],
    ['crypt', 'the east seal', (state) => { state.seals.east = false; allDead(state); }],
    ['crypt', 'the archive key', (state) => { state.archiveKey = false; }],
    ['crypt', "the Warden's spoils", (state) => reopen(state, 'warden-spoils')],
    ['crypt', 'every guardian dead', stir('westGate')],
    ['shore', "the captain's chest", (state) => reopen(state, 'captain-chest')],
    ['shore', 'every sailor dead', stir('shoreDunes')],
  ]) assert.deepEqual(setOut(journey, change), ['dungeon', journey, false], `the way home requires ${missing}`);

  for (const spoil of [
    (state) => { state.seals.east = false; allDead(state); },
    (state) => reopen(state, 'captain-chest'),
    (state) => reopen(state, 'crown-rest'),
    (state) => { state.chapter = 'shore'; },
    (state) => { state.chapter = 'ravenrest'; },
    (state) => { state.mode = 'dungeon'; },
    (state) => { state.chapter = 'moon'; },
  ]) {
    const broken = structuredClone(completed);
    spoil(broken.state);
    assert.throws(() => core.loadCheckpoint(broken), /Invalid checkpoint (outcome|chapter)/);
  }
  assert.equal(core.describe().finished, false);
});

test('in the overrun village, everyone who is saved helps, and the crown goes back only once the Warden is down', () => {
  const core = freshCore();
  core.setHero('mage');
  let arrival;
  runDelve(core, { onStep: () => { if (core.describe().chapter === 'ravenrest') arrival ??= core.saveCheckpoint(); } });
  core.loadCheckpoint(arrival);
  const { mode, room, player } = core.describe();
  assert.deepEqual([mode, room, player.hp], ['dungeon', 'ravenRoad', player.maxHp]);
  const go = (...steps) => {
    for (const [corridorId, x, z] of steps) {
      assert.equal(core.openGate(corridorId).ok, true, corridorId);
      assert.equal(core.moveTo(x, z).ok, true, corridorId);
    }
  };
  // What one heal costs says how much Vale has done, and nobody else changes it.
  const healWait = () => {
    const { state, events } = core.saveCheckpoint();
    const probe = createGameCore();
    probe.loadCheckpoint({ state: { ...state, playerHp: state.playerHp - 20, actionCooldowns: { ...state.actionCooldowns, extra: 0 } }, events });
    assert.equal(probe.useAction('extra').ok, true);
    return probe.describe().player.cooldowns.extra;
  };
  core.moveTo(0, -350);
  go(['raven-gate', 0, -360]);
  core.clearRoom('ravenGate');
  core.moveTo(0, -375.5);
  go(['raven-street', 0, -386]);
  core.clearRoom('ravenStreet');
  const before = healWait();

  core.moveTo(0, -405.5);
  const shut = core.openGate('raven-square');
  assert.equal(shut.ok, false);
  assert.match(shut.reason, /still out there: Ranger Rowan and Guard Elin and Tinker Vale/);

  core.moveTo(11.5, -395);
  go(['raven-forge', 22, -395]);
  assert.equal(healWait(), before, 'nobody is safe while the dead stand around them');
  core.clearRoom('ravenForge');
  assert.ok(Math.abs(healWait() / before - 0.88) < 0.02, `Vale's oil makes ${before}s ${healWait()}s`);
  core.moveTo(...WORLD_DATA.tales.find(({ id }) => id === 'vale-forge').position);
  assert.equal(core.interact().taleId, 'vale-forge');

  core.moveTo(21, -395);
  go(['raven-forge', 11, -395]);
  core.moveTo(-11.5, -395);
  go(['raven-market', -22, -395]);
  core.clearRoom('ravenMarket');
  core.moveTo(-21, -395);
  go(['raven-market', -11, -395]);
  core.moveTo(0, -405.5);
  assert.match(core.openGate('raven-square').reason, /still out there: Ranger Rowan\.$/);
  core.moveTo(0, -385);
  go(['raven-street', 0, -375]);
  core.moveTo(10.5, -367);
  go(['raven-yard', 21, -367]);
  core.clearRoom('ravenYard');
  core.moveTo(20, -367);
  go(['raven-yard', 10, -367]);
  core.moveTo(0, -375.5);
  go(['raven-street', 0, -386]);
  core.moveTo(0, -405.5);
  go(['raven-square', 0, -416]);
  core.moveTo(-1.6, -433.6);
  assert.match(core.interact().reason, /The Warden will not let you near the grave/);
  core.clearRoom('ravenSquare');
  assert.equal(core.interact().chestId, 'crown-rest');
  core.tick(0.2);
  assert.deepEqual([core.describe().mode, core.describe().chapter, core.describe().finished], ['town', 'home', false]);
});

test('back in the village, Vale reads the chart before Elin opens the coast road, and the hero stays the same', () => {
  const core = freshCore();
  let home;
  runDelve(core, { onStep: () => { if (core.describe().chapter === 'shore') home ??= core.saveCheckpoint(); } });
  core.loadCheckpoint(home);
  const visit = (role) => {
    const beside = { Hunter: [[0.5, 7], [0.8, 9.6]], Artificer: [[0.5, 7], [5, 5]], 'Town guard': [[0.5, 7], [-3, 6], [-5.2, 4.6]] }[role];
    for (const [x, z] of beside) assert.equal(core.moveTo(x, z).ok, true, role);
    assert.equal(core.talkTo(role).ok, true, role);
    core.tick(2);
  };
  const { level, learned } = core.describe().hero;
  assert.ok(level > 1 && learned.length > 0, 'what was learned stays learned');
  assert.deepEqual(core.setHero('mage'), { ok: false, reason: 'locked-in-dungeon' });
  assert.deepEqual(core.setDifficulty('heroic'), { ok: false, reason: 'locked-in-dungeon' });

  // Nobody else can open the road, and Elin only once someone has read the chart.
  for (const role of ['Hunter', 'Town guard']) {
    visit(role);
    assert.deepEqual([core.describe().mode, core.describe().chartRead], ['town', false], role);
  }
  visit('Artificer');
  assert.equal(core.describe().chartRead, true);
  visit('Hunter');
  assert.equal(core.describe().mode, 'town', 'Rowan cannot open the road');
  visit('Town guard');
  const { mode, chapter, room, discoveredRooms } = core.describe();
  assert.deepEqual([mode, chapter, room], ['dungeon', 'shore', 'shoreLanding']);
  assert.ok(discoveredRooms.includes('wardenKeep') && discoveredRooms.includes('shoreLanding'));
  assert.doesNotThrow(() => core.loadCheckpoint(core.saveCheckpoint()));
});

test('Wren is only in the village at the end, and only they can finish the run', () => {
  const early = freshCore();
  early.moveTo(-3, 10);
  assert.equal(early.talkTo('Lost hero').reason, 'no-such-npc');
  const core = freshCore();
  let home;
  runDelve(core, { onStep: () => { if (core.describe().chapter === 'home') home ??= core.saveCheckpoint(); } });
  core.loadCheckpoint(home);
  for (const [x, z] of [[0.5, 7], [0.8, 9.6]]) assert.equal(core.moveTo(x, z).ok, true);
  assert.equal(core.talkTo('Hunter').ok, true);
  assert.equal(core.describe().finished, false, 'telling Rowan puts nothing back');
  assert.equal(core.moveTo(-3, 10).ok, true);
  assert.equal(core.interact().npc, 'Wren');
  assert.equal(core.describe().finished, true);
});

test('notes can be read again and again, and nobody tells a tale in the middle of a fight', () => {
  const core = freshCore();
  enterDungeon(core);
  core.openGate('entry-corridor');
  core.moveTo(0, 14);
  const [note] = WORLD_DATA.tales.filter(({ roomId }) => roomId === 'hub');
  assert.equal(core.interact().ok, false, 'out of reach');
  core.clearRoom('hub');
  core.moveTo(...note.position);
  while (core.interact().kind === 'loot');
  for (const time of ['once', 'twice']) assert.deepEqual([core.interact().taleId, core.describe().lastInteraction], [note.id, { kind: 'tale', id: note.id }], time);
  const there = { currentRoomId: 'hub', living: 0 };
  assert.deepEqual([isTaleOpen(note, there), isTaleOpen(note, { ...there, living: 1 }), isTaleOpen(note, { ...there, currentRoomId: 'westGate' })], [true, false, false]);
});

test('a blocked move stops in a living room and a defeated run rejects a room-clear retry', () => {
  const core = freshCore();
  enterHub(core);
  core.openGate('west-corridor');
  core.moveTo(-26, 9); // walk into westGate without clearing it
  assert.equal(core.moveTo(0, 9).reason, 'unreachable');
  assert.equal(core.describe().failed, false);
  let seconds = 0;
  while (!core.describe().failed && seconds < 600) {
    core.tick(1);
    seconds += 1;
  }
  const view = core.describe();
  assert.equal(view.failed, true);
  assert.equal(view.player.hp, 0);
  assert.ok(core.getEvents().some((event) => event.type === 'run-finished' && event.success === false));
  const terminal = core.saveCheckpoint();
  assert.equal(core.clearRoom('westGate').ok, false);
  assert.deepEqual(core.saveCheckpoint(), terminal);
});

test('a draft from the floor heals the hero, up to full vitality', () => {
  const core = freshCore();
  enterHub(core);
  core.openGate('west-corridor');
  core.moveTo(-26, 9); // westGate: guardians alive
  assert.ok(core.tick(3)); // soak hits so there is vitality to restore
  const hpAfterHits = core.describe().player.hp;
  assert.ok(hpAfterHits < core.describe().player.maxHp);
  core.clearRoom('westGate'); // accelerated combat affordance stops the damage
  assert.ok(core.describe().enemies.filter((enemy) => enemy.roomId === 'westGate')
    .every((enemy) => enemy.dead && enemy.hp === 0));
  const draft = core.describe().loot.find((drop) => drop.itemId === 'healingDraft' && drop.x < -18);
  assert.ok(draft, 'rusher should drop a healing draft');
  assert.equal(core.moveTo(draft.x, draft.z).ok, true);
  assert.equal(core.interact().kind, 'loot');
  assert.equal(core.describe().player.drafts, 1);
  // The levels gained above healed the hero, so hurt them again.
  const hurt = core.saveCheckpoint();
  hurt.state.playerHp -= 10;
  core.loadCheckpoint(hurt);

  assert.deepEqual(core.drink(), { ok: true, drafts: 0 });
  assert.equal(core.describe().player.hp, core.describe().player.maxHp, 'a draft stops at full vitality');
  assert.equal(core.drink().reason, 'no-drafts');
});

test('what someone in a fight sees is what the whole description says', () => {
  const core = freshCore();
  enterDungeon(core);
  let looks = 0;
  const compare = (roomId) => {
    const { failed, player, effects, threats, enemies, room } = core.describe();
    const seen = core.describeFight(roomId);
    assert.equal(seen.failed, failed);
    assert.deepEqual(seen.player, { x: player.x, z: player.z, hp: player.hp, maxHp: player.maxHp, drafts: player.drafts });
    assert.deepEqual([seen.effects.animal, seen.effects.prey], [effects.animal, effects.prey]);
    assert.deepEqual(seen.threats, threats);
    const standing = enemies.filter(({ dead, roomId: at }) => !dead && at === (roomId ?? room));
    assert.deepEqual(seen.standing.map(({ profileKey, isCasting, ...rest }) => rest), standing.map(({ id, x, z, hp, dormant, calledBy, boss, champion }) => ({ id, x, z, hp, dormant, calledBy, boss, champion })));
    looks += 1;
  };
  const { roomId } = core.describe().enemies[0];
  compare();
  compare(roomId);
  // What was seen stays as it was, whatever happens next.
  const before = core.describeFight();
  const copy = structuredClone(before);
  core.moveTo(before.player.x + 1, before.player.z);
  core.tick(1);
  assert.deepEqual(before, copy);
  compare();
  assert.equal(looks, 3);
});

test('replaying the same actions produces identical event logs', () => {
  const run = () => {
    const core = freshCore();
    enterDungeon(core);
    core.moveTo(0, 12.5);
    core.clearRoom('hub');
    return JSON.stringify(core.getEvents());
  };
  assert.equal(run(), run());
});

test('victory requires objectives complete AND standing at the exit', () => {
  const core = freshCore();
  enterDungeon(core);
  const view = core.describe();
  assert.equal(view.objectives.complete, false);
  core.tick(2.0);
  assert.equal(core.describe().finished, false);
});

test('subdividing a combat tick preserves hits and vitality', () => {
  const core = freshCore();
  enterHub(core);
  core.openGate('west-corridor');
  core.moveTo(-26, 9);
  const start = core.saveCheckpoint();
  for (let i = 0; i < 130; i += 1) core.tick(0.1);
  const hits = core.getEvents().slice(start.events.length);
  assert.ok(hits.some(({ type }) => type === 'player-damaged'));
  const hp = core.describe().player.hp;
  core.loadCheckpoint(start);
  for (let i = 0; i < 260; i += 1) core.tick(0.05);
  assert.deepEqual(core.getEvents().slice(start.events.length), hits);
  assert.equal(core.describe().player.hp, hp);
});

test('waiting the advertised relic cooldown makes the action ready', () => {
  const core = freshCore();
  enterBurialHall(core, -23);
  const checkpoint = core.saveCheckpoint();
  checkpoint.state.gear.relic = { itemId: 'frostRune', value: 0.25 };
  core.loadCheckpoint(checkpoint);
  assert.ok(checkpoint.state.actionCooldowns.interrupt === 0);
  const [{ id }] = guardiansIn(core, 'westGate').sort((first, second) => second.hp - first.hp);
  const strike = () => {
    const { x, z } = core.describe().enemies.find((enemy) => enemy.id === id);
    core.moveTo(x + 1.2, z);
    return core.useAction('interrupt', id);
  };
  assert.equal(strike().ok, true);
  core.tick(1);
  const blocked = core.useAction('interrupt', id);
  assert.equal(blocked.reason, 'cooldown');
  assert.equal(blocked.remaining, core.describe().player.cooldowns.interrupt);
  core.tick(blocked.remaining);
  assert.equal(strike().ok, true);
});

test('invalid command arguments leave the headless run unchanged', () => {
  const core = freshCore();
  enterHub(core);
  core.openGate('west-corridor');
  core.moveTo(-23, 9);
  const before = core.saveCheckpoint();
  assert.equal(core.moveTo(NaN, 9).reason, 'invalid-position');
  assert.equal(core.useAction('toString', 'westGate:0').reason, 'unknown-action');
  assert.equal(core.tick(NaN).reason, 'invalid-delta');
  assert.deepEqual(core.saveCheckpoint(), before);
});

test('the walkthrough takes whatever fell in front of a chest, and needs a fresh game', () => {
  const raw = structuredClone(WORLD_DATA.raw);
  // Someone who falls right in front of the Archive's cache, and drops a draft.
  for (const { foes } of raw.encounters.northLibrary) foes[0] = ['rusher', 0, -6];
  const core = createGameCore({ worldData: loadWorldData(raw) });
  core.startNewGame();
  runDelve(core);
  assert.equal(core.describe().finished, true);
  assert.throws(() => runDelve(core), /fresh game/);
});

test('a relic is swapped by hand, and the one put down lets a chest go first', () => {
  const core = freshCore();
  enterDungeon(core);
  core.openGate('entry-corridor');
  core.moveTo(0, 14);
  core.clearRoom('hub');
  core.moveTo(-9.4, 13.6);
  const [worn, found] = [{ itemId: 'emberCharm', value: 0.2 }, { itemId: 'frostRune', value: 0.3 }];
  const checkpoint = core.saveCheckpoint();
  checkpoint.state.gear.relic = worn;
  checkpoint.state.loot = [lying('frostRune', 0.3, -9.4, 13.6)];
  core.loadCheckpoint(checkpoint);

  assert.equal(core.interact().kind, 'loot');
  assert.deepEqual(core.describe().player.gear.relic, found);
  assert.deepEqual(core.describe().loot.map(({ itemId, value, discarded }) => [itemId, value, discarded]), [['emberCharm', 0.2, true]]);
  assert.equal(core.interact().kind, 'chest');
  assert.equal(core.interact().kind, 'loot');
  assert.deepEqual(core.describe().player.gear.relic, worn);
  core.loadCheckpoint(core.saveCheckpoint());
  assert.deepEqual(core.describe().player.gear.relic, worn);
});

test('gear can be put down in the crypt, and picked up again with E', () => {
  const core = freshCore();
  assert.deepEqual(core.putDown('relic'), { ok: false, reason: 'not-in-dungeon' });
  enterDungeon(core);
  assert.deepEqual(core.putDown('weapon'), { ok: false, reason: 'nothing-worn' });
  assert.deepEqual(core.putDown('hat'), { ok: false, reason: 'nothing-worn' });
  const worn = { itemId: 'emberCharm', value: 0.2 };
  const checkpoint = core.saveCheckpoint();
  checkpoint.state.gear.relic = worn;
  core.loadCheckpoint(checkpoint);
  assert.deepEqual(core.putDown('relic'), { ok: true, itemId: 'emberCharm' });
  core.tick(1);
  assert.equal(core.describe().player.gear.relic, null);
  assert.equal(core.describe().loot.at(-1).discarded, true);
  assert.equal(core.interact().kind, 'loot');
  assert.deepEqual(core.describe().player.gear.relic, worn);
});

test('Heroic Crypt scales enemy HP in town and locks once inside the crypt', () => {
  const core = freshCore();
  const standardHp = core.describe().enemies.find((e) => e.id === 'westGate:0').maxHp;
  assert.equal(core.setDifficulty('heroic').ok, true);
  assert.equal(core.describe().difficulty, 'heroic');
  const heroicHp = core.describe().enemies.find((e) => e.id === 'westGate:0').maxHp;
  assert.ok(Math.abs(heroicHp - standardHp * WORLD_DATA.difficulties.heroic.enemyHpMult) <= 1);

  enterDungeon(core);
  assert.equal(core.setDifficulty('standard').ok, false);
  assert.equal(core.describe().difficulty, 'heroic');
});

test('a hero is chosen in town, earns key 3 from a cleared room, and learns skills with what the kills are worth', () => {
  const core = freshCore();
  assert.equal(core.describe().hero.id, 'knight');
  assert.equal(core.setHero('nobody').ok, false);
  assert.equal(core.setHero('mage').ok, true);
  assert.equal(core.describe().player.maxHp, WORLD_DATA.heroes.roster.mage.maxHp);

  enterDungeon(core);
  assert.equal(core.setHero('knight').ok, false, 'the hero is locked for the run');
  assert.equal(core.useAction('signature').reason, 'locked');
  assert.equal(core.learnSkill('triple_bolt').reason, 'no-points');
  core.openGate('entry-corridor');
  core.moveTo(0, 12.5);
  core.clearRoom('hub');
  assert.equal(core.useAction('signature').reason, 'locked', 'the bell teaches something else');
  core.openGate('west-corridor');
  core.moveTo(-26, 9);
  core.clearRoom('westGate');
  assert.equal(core.describe().hero.signatureUnlocked, true);
  assert.equal(core.useAction('signature').reason, 'invalid-target', 'ready, but nobody is left');

  const { level, pointsLeft } = core.describe().hero;
  assert.deepEqual([level, pointsLeft], [3, 7]);
  assert.equal(core.describe().player.maxHp, Math.round(WORLD_DATA.heroes.roster.mage.maxHp * growthAt(WORLD_DATA.heroes, level).vitality));
  assert.equal(core.learnSkill('parry').reason, 'unknown-skill', "another hero's skill");
  assert.equal(core.learnSkill('brittle').reason, 'needs-row');
  assert.equal(core.useAction('skill2').reason, 'not-learned');
  assert.equal(core.useAction('ultimate').reason, 'not-learned');
  assert.equal(core.learnSkill('ring_of_ice').ok, true);
  assert.equal(core.learnSkill('ring_of_ice').ok, true, 'and its second level');
  assert.equal(core.learnSkill('ring_of_ice').reason, 'needs-version');
  assert.equal(core.learnSkill('ice_armor').ok, true);
  assert.equal(core.learnSkill('blizzard').ok, true, 'four points opened its row, and three more are from the bell');
  assert.equal(core.learnSkill('blizzard').ok, true);
  assert.equal(core.learnSkill('ring_of_ice.never_alone').reason, 'no-points');
  assert.equal(core.learnSkill('frostbite').reason, 'no-points');

  const stolen = core.saveCheckpoint();
  stolen.state.learned.push('frostbite');
  assert.throws(() => core.loadCheckpoint(stolen), /Invalid checkpoint hero/, 'more skills than points');

  const restored = freshCore();
  restored.loadCheckpoint(core.saveCheckpoint());
  assert.deepEqual(restored.describe(), core.describe());
});

test('the Bell Keeper and those the bell wakes fall to any hero, and are worth three skill points, five drafts, and a poor blade', () => {
  for (const [heroId, { tree }] of Object.entries(WORLD_DATA.heroes.roster)) {
    for (const difficulty of ['standard', 'heroic']) {
      const core = freshCore();
      core.setHero(heroId);
      core.setDifficulty(difficulty);
      enterDungeon(core);
      const [keeper, ...others] = guardiansIn(core, 'hub');
      core.openGate('entry-corridor');
      core.moveTo(0, 14);
      const { position: [x, z], roomId } = WORLD_DATA.bell;
      assert.deepEqual([keeper.profileKey, others.length, keeper.roomId], ['bellKeeper', 10, roomId]);
      assert.ok(others.every(({ dormant }) => dormant), 'nobody else is there yet');
      assert.ok(Math.hypot(keeper.x - x, keeper.z - z) < INTERACT_RADII.bell, 'at the bell');
      const before = core.describe();
      assert.equal(fight(core, 'hub', { dodges: 0 }), true, `${heroId} on ${difficulty}`);
      const { hero, player, loot, elapsed } = core.describe();
      assert.ok(player.hp > player.maxHp * 0.6, `${heroId} on ${difficulty} is left with ${player.hp}`);
      assert.ok(elapsed - before.elapsed > 2 && elapsed - before.elapsed < 60, `${heroId} on ${difficulty} takes ${elapsed - before.elapsed} s`);
      assert.deepEqual([hero.points, hero.pointsLeft, hero.level, hero.experience, hero.signatureUnlocked], [3, 3, 1, 0, false]);
      assert.deepEqual(loot.map(({ itemId }) => itemId).sort(), [...Array(5).fill('healingDraft'), 'rustedBlade']);
      for (const { x: lootX, z: lootZ } of loot) {
        assert.equal(core.moveTo(lootX, lootZ).ok, true);
        while (core.interact().kind === 'loot');
      }
      const { gear, drafts } = core.describe().player;
      // A Rogue has stolen some on top of these.
      assert.deepEqual([gear.weapon.itemId, gear.armour, gear.relic, drafts - player.drafts], ['rustedBlade', null, null, 5]);
      if (heroId !== 'rogue') assert.equal(player.drafts, 0);
      for (const { id } of tree[0].skills.slice(0, 3)) assert.equal(core.learnSkill(id).ok, true, id);
      assert.equal(core.describe().hero.pointsLeft, 0);

      // Out of the hub and back again.
      core.moveTo(-6, 10);
      core.openGate('west-corridor');
      core.moveTo(-26, 9);
      core.clearRoom('westGate');
      core.openGate('west-corridor');
      core.moveTo(-8, 9);
      assert.equal(core.describe().room, 'hub');
      assert.equal(guardiansIn(core, 'hub').length, 0, 'nobody keeps the bell twice');
      assert.equal(core.describe().loot.filter(({ itemId }) => itemId === 'rustedBlade').length, 0, 'and it drops nothing twice');
    }
  }
});

test('the lessons at the bell come one at a time, and end once the hero has done them', () => {
  const start = {
    vitality: 1, drafts: 0, hasDrunk: false, canLearn: true, learned: [], hasDrops: true, wearsFirstFind: false, hasSeenGear: false,
  };
  assert.equal(nextLesson(start), 'learn');
  const learned = { ...start, canLearn: false, learned: ['parry'] };
  assert.equal(nextLesson(learned), 'pick-up');
  const wearing = { ...learned, hasDrops: false, wearsFirstFind: true, drafts: 1 };
  assert.equal(nextLesson(wearing), 'look');
  const seen = { ...wearing, hasSeenGear: true };
  assert.equal(nextLesson(seen), null, 'nobody has to drink when they are well');
  assert.equal(nextLesson({ ...seen, vitality: 0.5 }), 'drink');
  assert.equal(nextLesson({ ...start, drafts: 1, vitality: 0.5 }), 'drink', 'which cannot wait');
  assert.equal(nextLesson({ ...seen, vitality: 0.5, hasDrunk: true }), null);
  assert.equal(nextLesson({ ...seen, vitality: 0.5, drafts: 0 }), null);
  assert.equal(nextLesson({ ...wearing, wearsFirstFind: false }), null, 'a better weapon came first');
  assert.equal(nextLesson({ ...start, canLearn: false, hasDrops: false }), null);
});

test('an ultimate unlocks once, with its bar full, and survives a checkpoint', () => {
  const core = freshCore();
  core.startNewGame();
  core.setHero('mage');
  const ready = ({ hero }) => hero.level >= ULTIMATE_LEVEL;
  // Learns skills on the way, but leaves the ultimate alone.
  runDelve({ ...core, unlockUltimate: () => {} }, { until: ready });
  assert.deepEqual([core.describe().hero.ultimateId, core.useAction('ultimate').reason], [null, 'not-learned']);
  assert.equal(core.unlockUltimate('angel').reason, 'unknown-ultimate');
  assert.equal(core.unlockUltimate('timeStop').reason, 'needs-points');
  assert.equal(core.unlockUltimate('skyFalls').ok, true);
  assert.deepEqual([core.describe().hero.ultimateId, core.describe().effects.charge], ['skyFalls', 1]);
  assert.equal(core.unlockUltimate('skyFalls').reason, 'already-unlocked');
  assert.equal(core.useAction('ultimate').reason, 'nobody-here');

  const saved = core.saveCheckpoint();
  const restored = freshCore();
  restored.loadCheckpoint(saved);
  assert.equal(restored.describe().hero.ultimateId, 'skyFalls');
  for (const [stolen, change] of [['angel', {}], ['skyFalls', { enemies: saved.state.enemies.map((enemy) => ({ ...enemy, dead: false, hp: enemy.maxHp })), learned: [] }]]) {
    const copy = structuredClone(saved);
    Object.assign(copy.state, change, { ultimateId: stolen });
    assert.throws(() => restored.loadCheckpoint(copy), TypeError, stolen);
  }
});

test('what is no better stays on the floor, and so does a draft too many', () => {
  const core = freshCore();
  enterDungeon(core);
  const { x, z } = core.describe().player;
  const checkpoint = core.saveCheckpoint();
  Object.assign(checkpoint.state, { drafts: MOST_DRAFTS });
  checkpoint.state.gear.weapon = { itemId: 'greedTooth', value: 0.2 };
  checkpoint.state.loot = [lying('ossuaryEdge', 0.19, x, z), lying('healingDraft', 0, x, z)];
  core.loadCheckpoint(checkpoint);
  assert.equal(core.interact().reason, 'nothing-nearby');
  checkpoint.state.loot[0].value = 0.21;
  core.loadCheckpoint(checkpoint);
  assert.equal(core.interact().itemId, 'ossuaryEdge');
  assert.deepEqual(core.describe().loot.map(({ itemId }) => itemId), ['healingDraft'], 'the outdone weapon is gone');
  for (const change of [{ drafts: MOST_DRAFTS + 1 }, { drafts: -1 }, { gear: { weapon: { itemId: 'frostRune', value: 1 }, armour: null, relic: null } }]) {
    const broken = structuredClone(checkpoint);
    Object.assign(broken.state, change);
    assert.throws(() => core.loadCheckpoint(broken), TypeError, JSON.stringify(change));
  }
});

test('an ability used without a target goes for the closest enemy', () => {
  const core = freshCore();
  enterHub(core);
  assert.equal(core.useAction('attack').reason, 'invalid-target');
  core.openGate('west-corridor');
  core.moveTo(-24, 9);
  const { player, enemies } = core.describe();
  const [closest] = enemies.filter(({ roomId, dead }) => roomId === 'westGate' && !dead)
    .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
  core.moveTo(closest.x + 1, closest.z);
  assert.equal(core.useAction('attack').ok, true);
  assert.ok(core.describe().enemies.find(({ id }) => id === closest.id).hp < closest.hp);
});

test('the hero is settled once the trail opens', () => {
  const core = freshCore();
  assert.equal(core.setHero('mage').ok, true);
  const rowan = WORLD_DATA.town.npcs.find(({ role }) => role === 'Hunter');
  core.moveTo(...rowan.position);
  assert.equal(core.talkTo('Hunter').ok, true);
  assert.deepEqual(core.setHero('knight'), { ok: false, reason: 'locked-in-dungeon' });
});

test('a checkpoint with a broken beast is refused', () => {
  const core = freshCore();
  core.setHero('beastmaster');
  enterDungeon(core);
  for (const damage of [{ maxHp: 5000 }, { hp: -1 }, { cooldown: Number.NaN }, { windup: '1' }, { stuck: -1 }, { remaining: 'soon' }, { kind: 'bear' }]) {
    const checkpoint = core.saveCheckpoint();
    Object.assign(checkpoint.state.companions[0], damage);
    assert.throws(() => core.loadCheckpoint(checkpoint), /Invalid checkpoint/, JSON.stringify(damage));
  }
  core.loadCheckpoint(core.saveCheckpoint());
});

test('the wolf starts with the Beastmaster, follows through gates, and fights on its own', () => {
  const core = freshCore();
  core.setHero('beastmaster');
  enterDungeon(core);
  assert.deepEqual(core.describe().companions.map(({ kind }) => kind), ['wolf']);
  core.openGate('entry-corridor');
  core.moveTo(0, 12.5);
  core.clearRoom('hub');
  core.openGate('west-corridor');
  core.moveTo(-24, 9);
  const { player, companions: [wolf], enemies } = core.describe();
  assert.ok(Math.hypot(wolf.x - player.x, wolf.z - player.z) < 12, 'the wolf came along');
  const health = (list) => list.reduce((sum, { hp }) => sum + hp, 0);
  core.tick(5);
  assert.ok(health(core.describe().enemies) < health(enemies), 'the wolf hurts foes without orders');
});
