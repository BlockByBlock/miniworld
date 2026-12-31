import { strict as assert } from 'node:assert';
import test from 'node:test';

import { foeStrength, groupFor, planRun, setStrength } from '../src/game/crypt-plan.js';
import { stepClear } from '../src/game/delve-route.js';
import { LESSON_PAUSE, createFoeState, createFoes, isInside } from '../src/game/foes.js';
import { distanceToLine, lineWithin } from '../src/game/lines.js';
import { foeGrowth } from '../src/game/world-rules.js';
import { WORLD_DATA } from '../src/world-data.js';

const { enemyProfiles } = WORLD_DATA;
const BOUNDS = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };

// One room around the origin, with plain points for bodies. Nothing here has
// furniture, so whoever moves covers the whole way unless the wall is reached.
function room(kinds, { hero = { x: 0, z: 0 }, companions = [], traps = [], profiles = enemyProfiles, playerHp = Infinity } = {}) {
  const events = [];
  const list = [];
  const add = (profileKey, x, z, fields = {}) => {
    const profile = profiles[profileKey];
    const { id = `foe-${list.length}`, wave, calledBy, ...rest } = fields;
    const foe = {
      id, name: profile.name, ...createFoeState({ profileKey, roomId: 'room', wave, calledBy }, profile), x, z, hp: profile.maxHp, maxHp: profile.maxHp, ...rest,
    };
    list.push(foe);
    return foe;
  };
  kinds.forEach((entry) => add(...entry));
  const hurt = [];
  const state = { currentRoomId: 'room', companions, playerHp };
  const inside = (value) => Math.min(9.4, Math.max(-9.4, value));
  const foes = createFoes({
    getState: () => state,
    profiles,
    boundsOf: () => BOUNDS,
    trapsIn: () => traps,
    listFoes: () => list,
    positionOf: (entity) => (entity === 'hero' ? hero : entity),
    combat: {
      paceOf: () => 1,
      restPaceOf: () => 1,
      victimsFor: () => ['hero', ...companions.filter(({ down }) => !down)],
      hurt(victim, amount, info) {
        hurt.push({ victim, amount, ...info });
        if (victim === 'hero') state.playerHp -= amount;
      },
      hurtFoe(foe, amount) {
        if (foe.shield > 0) {
          foe.shield = Math.max(0, foe.shield - amount);
          return;
        }
        foe.hp = Math.max(0, foe.hp - amount);
        if (foe.hp === 0) foe.dead = true;
      },
      snare: (seconds) => events.push({ type: 'snare', seconds }),
    },
    host: {
      move(foe, dx, dz) {
        const { x, z } = foe;
        Object.assign(foe, { x: inside(x + dx), z: inside(z + dz) });
        return Math.hypot(foe.x - x, foe.z - z);
      },
      place: (foe, x, z) => Object.assign(foe, { x: inside(x), z: inside(z) }),
      face() {},
      act() {},
    },
    emit: (type, payload) => events.push({ type, ...payload }),
  });
  const pass = (seconds, each = () => {}) => {
    for (let time = 0; time < seconds - 1e-9; time += 0.1) {
      foes.step(0.1);
      each(foes);
    }
  };
  return { foes, list, events, hurt, hero, state, pass, named: (type) => events.filter((event) => event.type === type) };
}

test('marks on the floor hit exactly those who stand in them', () => {
  const circle = { type: 'circle', x: 1, z: 1, radius: 2 };
  assert.deepEqual([[1, 2.9], [1, 3.1]].map(([x, z]) => isInside({ x, z }, circle)), [true, false]);
  const ring = { type: 'ring', x: 0, z: 0, inner: 2, radius: 5 };
  assert.deepEqual([1.9, 2.1, 4.9, 5.1].map((x) => isInside({ x, z: 0 }, ring)), [false, true, true, false]);
  const line = { type: 'line', x0: 0, z0: 0, x1: 0, z1: 6, width: 2 };
  assert.deepEqual([[1.4, 3], [1.5, 3], [0, -1.6]].map(([x, z]) => isInside({ x, z }, line)), [true, false, false]);
});

test('a lane ends at the wall', () => {
  assert.deepEqual(lineWithin({ x0: 0, z0: 0, x1: 0, z1: 20 }, BOUNDS), { x0: 0, z0: 0, x1: 0, z1: 10 });
  assert.deepEqual(lineWithin({ x0: 0, z0: 0, x1: -5, z1: 5 }, BOUNDS), { x0: 0, z0: 0, x1: -5, z1: 5 });
  const corner = lineWithin({ x0: 5, z0: 5, x1: 25, z1: 15 }, BOUNDS);
  assert.deepEqual([corner.x1, corner.z1], [10, 7.5]);
  assert.equal(distanceToLine({ x: 10, z: 7.5 }, corner), 0);
});

test('an announced attack hits whoever stayed, and misses whoever stepped out', () => {
  for (const stays of [true, false]) {
    const { foes, hurt, hero, named, pass } = room([['pulser', 0, 6, { awake: true }]]);
    let warned = null;
    pass(8, () => {
      const [threat] = foes.threats();
      if (!threat || warned) return;
      warned = threat;
      if (!stays) Object.assign(hero, stepClear(hero, [threat], { speed: 4.2 }));
    });
    assert.equal(warned.label, 'DEATH PULSE');
    if (stays) assert.ok(hurt.length > 0 && hurt[0].amount === enemyProfiles.pulser.moves[0].damage);
    else assert.equal(named('dodged').length > 0, true);
    assert.equal(named('struck')[0].hitHero, stays);
  }
});

test('whoever is frozen drops the attack, and acts again afterwards', () => {
  const { foes, list: [ringer], hurt, pass } = room([['pulser', 0, 5, { awake: true }]]);
  while (foes.threats().length === 0) pass(0.1);
  ringer.frozenTimer = 2;
  pass(1.9);
  assert.deepEqual([foes.threats().length, hurt.length], [0, 0]);
  pass(8);
  assert.ok(hurt.length > 0);
});

test('nothing stops a boss in the middle of a leap or a charge', () => {
  const { list: [gulper], named, pass } = room([['gulper', 0, 7, { awake: true, moveTimers: [0, 99, 99, 99] }]]);
  while (named('threat').length === 0) pass(0.1);
  assert.equal(named('threat')[0].attack.label, 'BELLYFLOP');
  gulper.stunTimer = 0.8;
  pass(2);
  assert.deepEqual(named('struck').map(({ attack }) => attack.label).slice(0, 1), ['BELLYFLOP']);
  assert.ok(Math.hypot(gulper.x, gulper.z) < 3, 'it landed where it was going');

  // A toad is not that heavy.
  const small = room([['toad', 0, 6, { awake: true, moveTimers: [0] }]]);
  while (small.named('threat').length === 0) small.pass(0.1);
  small.list[0].stunTimer = 1.5;
  small.pass(1.4);
  assert.equal(small.named('struck').length, 0);
});

test('hunters go for whoever is farthest away, and the rest for whoever is closest', () => {
  const wolf = { x: 0, z: 6, uid: 'wolf', hp: 50 };
  const { list: [toad], hurt, named, pass } = room([['toad', 0, 7, { awake: true }]], { hero: { x: 0, z: 0 }, companions: [wolf] });
  while (named('threat').length === 0) pass(0.1);
  const [{ attack: { shapes: [mark] } }] = named('threat');
  assert.deepEqual([mark.x, mark.z], [0, 0], 'the leap is aimed at the hero, past the wolf');
  pass(1.2);
  assert.ok(Math.hypot(toad.x, toad.z) < 2, 'and it lands there');
  assert.equal(hurt.find(({ label }) => label === 'POUNCE').victim, 'hero');

  const guard = room([['guard', 0, 7, { awake: true }]], { companions: [wolf] });
  guard.pass(3);
  assert.ok(guard.hurt.length > 0 && guard.hurt.every(({ victim }) => victim === wolf));
});

test('an imp takes its own kind along when it blazes out', () => {
  const { list: [imp, husk], hurt, pass } = room([['imp', 0, 1.5, { awake: true }], ['husk', 0.5, 2.5, { awake: true }]]);
  pass(2.5);
  assert.equal(imp.dead, true);
  assert.equal(husk.dead, true);
  assert.ok(hurt.some(({ label }) => label === 'BLAZE OUT'));

  const guarded = room([['imp', 0, 1.5, { awake: true, shield: 50, maxShield: 50 }]]);
  guarded.pass(2.5);
  assert.equal(guarded.list[0].dead, true, 'no shield saves it from itself');
});

test('the fight stops the moment the hero falls', () => {
  const trap = { kind: 'vent', label: 'FIRE VENT', color: '#ff6a1c', x: 0, z: 0, radius: 1.7, every: 5, warn: 0.5, damage: 5, foeDamage: 45, first: 0.1 };
  const { hurt, pass } = room([[-1, 0], [1, 0], [0, 1]].map(([x, z]) => ['guard', x, z, { awake: true }]), { traps: [trap], playerHp: 1 });
  pass(3);
  assert.equal(hurt.length, 1);
});

test('a charge that runs into something leaves the charger dazed', () => {
  // Toward the near wall, so most of the way is missing.
  const { list: [tyrant], named, pass, hero } = room([['tyrant', 0, 3, { awake: true, moveTimers: [0, 99, 99, 99] }]], { hero: { x: 0, z: 8 } });
  pass(0.1);
  assert.equal(named('threat')[0].attack.label, 'INFERNAL CHARGE');
  Object.assign(hero, { x: 6, z: 8 });
  pass(1.2);
  assert.equal(named('dazed').length, 1);
  assert.ok(tyrant.stunTimer > 1);
  assert.equal(named('dodged').length, 1);
});

test('a charge at someone with their back to the wall still goes all the way', () => {
  const { list: [tyrant], hurt, named, pass } = room([['tyrant', 0, 6.8, { awake: true, moveTimers: [0, 99, 99, 99] }]], { hero: { x: 0, z: 9.2 } });
  pass(1.3);
  assert.equal(named('charged').length, 1);
  assert.equal(named('charged')[0].color, enemyProfiles.tyrant.moves[0].color);
  assert.ok(tyrant.z > 9, `stopped at ${tyrant.z.toFixed(2)}`);
  assert.equal(hurt[0]?.label, 'INFERNAL CHARGE');
});

test('called creatures come when called, fall with their caller, and can come again', () => {
  const kinds = [['caller', 0, 7, { id: 'c', awake: true }], ...[0, 1].map((call) => ['husk', 0, 7, { id: `c/husk-${call}`, calledBy: 'c' }])];
  const { list: [caller, ...husks], named, pass } = room(kinds);
  assert.ok(husks.every(({ dormant }) => dormant));
  while (named('summoned').length === 0) pass(0.1);
  assert.ok(husks.every(({ dormant, dead }) => !dormant && !dead));
  husks[0].dead = true;
  pass(13);
  assert.equal(husks[0].dead, false, 'the fallen one was called up again');
  caller.dead = true;
  pass(0.1);
  assert.ok(husks.every(({ dead }) => dead));
  assert.equal(named('crumbled').length, 2);
});

test('the second wave comes when one of the first is left', () => {
  const { list, named, pass } = room([['husk', 5, 5], ['husk', -5, 5], ['husk', 5, -5], ['guard', 0, 9, { wave: 2 }]]);
  pass(2);
  assert.equal(list[3].dormant, true);
  Object.assign(list[0], { dead: true });
  pass(0.2);
  assert.equal(list[3].dormant, true, 'two are left');
  Object.assign(list[1], { dead: true });
  pass(0.2);
  assert.equal(list[3].dormant, false);
  assert.deepEqual(named('wave').map(({ count }) => count), [1]);
});

test('the bell wakes the next ones only when nobody of the last wave is left, and gives the hero a moment', () => {
  const { list, named, pass } = room([['husk', 5, 5], ['husk', -5, 5], ['husk', 5, -5, { wave: 2, teaches: true }], ['husk', -5, -5, { wave: 3, teaches: true }]]);
  list[0].dead = true;
  pass(LESSON_PAUSE + 2);
  assert.equal(list[2].dormant, true, 'one is left');
  list[1].dead = true;
  pass(LESSON_PAUSE - 1);
  assert.equal(list[2].dormant, true, 'time to look around');
  pass(1.2);
  assert.deepEqual([list[2].dormant, list[3].dormant], [false, true]);
  assert.deepEqual(named('wave').map(({ isLesson }) => isLesson), [true]);
});

test('a chest with teeth waits until someone comes close', () => {
  const { list: [maw], hero, named, pass } = room([['greedmaw', 0, 8]]);
  pass(20);
  assert.equal(maw.awake, false);
  assert.equal(named('revealed').length, 0);
  hero.z = 5;
  pass(0.2);
  assert.equal(maw.awake, true);
  assert.equal(named('revealed').length, 1);

  // A bolt from afar wakes it all the same.
  const shot = room([['greedmaw', 0, 9]]);
  shot.list[0].awake = true;
  shot.pass(1);
  assert.equal(shot.named('revealed').length, 1);
});

test('a boss changes at the promised health, and its new moves are ready soon', () => {
  const { list: [gulper], named, pass } = room([['gulper', 0, 6, { awake: true, maxShield: 0 }]]);
  pass(1);
  assert.equal(gulper.phase, 0);
  gulper.hp = gulper.maxHp * 0.5;
  pass(0.1);
  assert.equal(gulper.phase, 1);
  assert.equal(gulper.shield, 170, 'Old Gulper hardens');
  assert.equal(named('phase').length, 1);
  pass(5);
  assert.equal(named('phase').length, 1, 'only once');
});

test('ghosts step behind their prey, and healers leave the healthy alone', () => {
  const { list: [wraith], named, pass } = room([['wraith', 0, 8, { awake: true, moveTimers: [0] }]]);
  pass(0.1);
  assert.equal(named('blinked').length, 1);
  assert.ok(Math.hypot(wraith.x, wraith.z) < 1.5);

  const pair = room([['support', 0, 8, { awake: true }], ['guard', 1, 8, { awake: true }]], { hero: { x: 0, z: -9 } });
  pair.pass(4);
  assert.equal(pair.named('mended-foe').length, 0);
  pair.list[1].hp -= 50;
  pair.pass(5);
  assert.ok(pair.named('mended-foe').length > 0);
});

test('traps warn first, and do not care whose feet are on them', () => {
  const trap = { kind: 'vent', label: 'FIRE VENT', color: '#ff6a1c', x: 0, z: 5, radius: 1.7, every: 5, warn: 1, damage: 5, foeDamage: 45, first: 1 };
  const { foes, list: [guard], hurt, hero, pass } = room([['guard', 0, 5, { frozenTimer: 99 }], ['guard', 9, 9]], { traps: [trap], hero: { x: 9, z: -9 } });
  pass(1.2);
  assert.deepEqual(foes.threats().map(({ label }) => label), ['FIRE VENT']);
  pass(1.2);
  assert.equal(guard.hp, guard.maxHp - 45);
  assert.equal(hurt.length, 0);
  Object.assign(hero, { x: 0, z: 5 });
  pass(6);
  assert.ok(hurt.some(({ label }) => label === 'FIRE VENT'));
});

test('traps rest once the room is clear', () => {
  const trap = { kind: 'spikes', label: 'SPIKES', color: '#ffffff', x: 0, z: 0, radius: 2, every: 2, warn: 1, damage: 5, foeDamage: 45 };
  const { foes, list: [guard], hurt, pass } = room([['guard', 9, 9]], { traps: [trap] });
  guard.dead = true;
  pass(20);
  assert.deepEqual([foes.threats().length, hurt.length], [0, 0]);

  // Also in the middle of a warning.
  const late = room([['guard', 0, 9]], { traps: [{ kind: 'vent', label: 'FIRE VENT', color: '#ff6a1c', x: 0, z: 0, radius: 1.7, every: 5, warn: 2, damage: 5, foeDamage: 45, first: 0.2 }] });
  late.pass(0.6);
  const [{ attack }] = late.named('threat');
  late.list[0].dead = true;
  late.pass(0.2);
  assert.deepEqual([late.foes.threats().length, attack.remaining], [0, 0], 'the warning goes out');
});

test('the same seed always digs the same crypt, and another one a different crypt', () => {
  assert.deepEqual(planRun(WORLD_DATA, 5), planRun(WORLD_DATA, 5));
  const layout = (seed) => WORLD_DATA.rooms.filter(({ id }) => WORLD_DATA.encounters[id]).map(({ id }) => groupFor(WORLD_DATA, seed, id).name).join();
  const layouts = new Set(Array.from({ length: 200 }, (_, seed) => layout(seed + 1)));
  assert.ok(layouts.size > 190, `${layouts.size} different crypts in 200`);
  for (const [roomId, groups] of Object.entries(WORLD_DATA.encounters)) {
    const drawn = new Set(Array.from({ length: 200 }, (_, seed) => groupFor(WORLD_DATA, seed, roomId).name));
    assert.equal(drawn.size, groups.length, `every group of ${roomId} comes up`);
  }
});

test('every group of a room is worth about the same experience', () => {
  for (const [roomId, groups] of Object.entries(WORLD_DATA.encounters)) {
    const worth = groups.map(({ foes }) => foes.reduce((sum, [profileKey]) => sum + enemyProfiles[profileKey].xp, 0));
    assert.ok(Math.max(...worth) - Math.min(...worth) <= 4, `${roomId}: ${worth}`);
  }
});

test('enemies grow with the hero: gently up to level 4, and then ordinary ones the fastest', () => {
  for (const isBoss of [false, true]) {
    const at = Array.from({ length: 30 }, (_, index) => foeGrowth(isBoss, index + 1));
    for (const key of Object.keys(at[0])) {
      at.slice(1).forEach((growth, index) => assert.ok(growth[key] >= at[index][key], `${key} at level ${index + 2}`));
      assert.ok(at[3][key] < at[0][key] * 1.35, `the first levels stay gentle: ${key}`);
    }
  }
  for (const key of ['hp', 'fury', 'might']) {
    const byLevel = (isBoss, level) => foeGrowth(isBoss, level)[key] / foeGrowth(isBoss, 4)[key];
    for (const level of [5, 9, 20]) assert.ok(byLevel(false, level) > byLevel(true, level), `${key} at level ${level}`);
  }
});

test('ordinary enemies attack more often after level 4, but heal no faster', () => {
  const fight = (kind, level) => {
    const { list, pass, named, hurt } = room([[kind, 1.5, 0], ['guard', 1.5, 1, { hp: 1, attackLock: Infinity }]]);
    const { haste, markHaste, marks } = foeGrowth(list[0].boss, level);
    Object.assign(list[0], { haste, markHaste, marks });
    pass(40);
    return { hits: hurt.length, healed: named('mended-foe').length };
  };
  for (const kind of ['guard', 'pulser']) {
    assert.equal(fight(kind, 4).hits, fight(kind, 1).hits);
    assert.ok(fight(kind, 7).hits > fight(kind, 4).hits * 1.15, kind);
  }
  assert.ok(fight('support', 4).healed > 1);
  assert.ok(fight('support', 7).healed <= fight('support', 4).healed);
});

test('a grown healer heals half as much more', () => {
  const mended = (might) => {
    const { pass, named } = room([['support', 1.5, 0, { might }], ['guard', 1.5, 1, { hp: 1, maxHp: 1e4, attackLock: Infinity }]]);
    pass(4);
    return named('mended-foe')[0].restored;
  };
  assert.equal(mended(7), mended(1) * 4);
});

test('what a grown enemy marks on the floor hurts more, and its other blows do not', () => {
  const blows = (kind, marks) => {
    const { list, pass, hurt } = room([[kind, 1.5, 0]]);
    list[0].marks = marks;
    pass(20);
    return hurt.map(({ amount }) => amount);
  };
  assert.deepEqual(blows('guard', 2), blows('guard', 1));
  assert.deepEqual(blows('pulser', 2), blows('pulser', 1).map((amount) => amount * 2));
});

test('strength keeps the share of health someone has left', () => {
  const foe = { hp: 50, maxHp: 100, shield: 0, dead: false };
  setStrength(foe, { baseMaxHp: 100, baseShield: 40 }, { hp: 1.5, fury: 3, might: 1.2, marks: 2, haste: 1.25 });
  assert.deepEqual([foe.maxHp, foe.hp, foe.shield, foe.maxShield, foe.might, foe.fury, foe.marks, foe.haste, foe.markHaste], [150, 75, 60, 60, 1.2, 2.5, 2, 1.25, 1]);
  const strengthOf = (roomId, boss, difficulty = 'standard', foeLevel = 12) => foeStrength(WORLD_DATA, { roomId, boss }, { difficulty, foeLevel });
  assert.equal(strengthOf('eastGate', false, 'heroic').hp, strengthOf('eastGate', false).hp * WORLD_DATA.difficulties.heroic.enemyHpMult);
  assert.deepEqual(strengthOf('eastGate', false), strengthOf('shoreHold', false), 'the hero counts, and not the room');
  // Whoever is called again and again gains half as much health, and hits as hard.
  const called = foeStrength(WORLD_DATA, { roomId: 'eastGate', boss: false, calledBy: 'caller' }, { difficulty: 'standard', foeLevel: 12 });
  assert.deepEqual(called, { ...strengthOf('eastGate', false), hp: (1 + strengthOf('eastGate', false).hp) / 2 });
  // The last fight has numbers of its own.
  const { strength, might } = WORLD_DATA.roomById.get('ravenSquare');
  for (const level of [20, 30]) assert.deepEqual(strengthOf('ravenSquare', true, 'standard', level), { hp: strength, fury: might, might });
});
