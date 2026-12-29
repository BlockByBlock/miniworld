import { strict as assert } from 'node:assert';
import test from 'node:test';

import { createCombat, createCombatState } from '../src/game/combat.js';
import { chooseVictim, isActive, leftBehind } from '../src/game/companions.js';
import { ABILITY_SLOTS, normalizeHeroChoice, resolveKit } from '../src/game/heroes.js';
import { planRun } from '../src/game/crypt-plan.js';
import {
  canLearnMore, experienceFrom, learnBlock, nextCost, normalizeLearned, pathTo, pointsLeft, pointsSpent, progressFrom, progressOf, withoutSkill,
} from '../src/game/skill-tree.js';
import { journeyOf } from '../src/game/world-rules.js';
import { WORLD_DATA } from '../src/world-data.js';

const { heroes } = WORLD_DATA;

// A hero who has learned one skill and whatever it needs.
const upTo = (heroId, skillId, level) => ({ heroId, learned: pathTo(heroes.roster[heroId], skillId, level) });

function foe(x, z, fields = {}) {
  return {
    x, z, hp: 100, maxHp: 100, dead: false, awake: false, roomId: 'room', profileKey: 'guard',
    frozenTimer: 0, stunTimer: 0, slowTimer: 0, burnTimer: 0, burnDps: 0, burnTickAccum: 0, burnCarry: 0,
    pendingEnemyAttack: null, ...fields,
  };
}

// One hero at the origin facing the given foes. Bolts land at once.
// `launch` and `canReach` stand in for bolts in flight and closed gates.
function arena(choice, enemies, fields = {}, { launch = (slot, ability, target, arrive) => arrive(), canReach = () => true } = {}) {
  let kit = resolveKit(heroes, choice);
  const state = {
    playerHp: kit.maxHp,
    playerMaxHp: kit.maxHp,
    level: 1,
    currentRoomId: 'room',
    playerBuffTimer: 0,
    actionCooldowns: Object.fromEntries(ABILITY_SLOTS.map((slot) => [slot, 0])),
    difficulty: 'standard',
    signatureUnlocked: true,
    companions: [],
    combat: createCombatState(),
    ...fields,
  };
  const hero = { x: 0, z: 0 };
  const events = [];
  const combat = createCombat({
    getState: () => state,
    getKit: () => kit,
    getRelic: () => null,
    getLevel: () => progressFrom(heroes, experienceFrom(enemies, WORLD_DATA)).level,
    difficulties: WORLD_DATA.difficulties,
    listEnemies: () => enemies,
    canReach,
    positionOf: (entity) => (entity === 'hero' ? hero : entity),
    launch,
    companionHost: {
      move(companion, dx, dz) {
        companion.x += dx;
        companion.z += dz;
        return Math.hypot(dx, dz);
      },
      warp: (companion) => Object.assign(companion, hero),
      act() {},
    },
    placeCompanion: (companion) => Object.assign(companion, hero),
    field: {
      moveHero: (x, z) => Object.assign(hero, { x, z }),
      pushEnemy(enemy, dx, dz) {
        enemy.x += dx;
        enemy.z += dz;
      },
      putCompanion: (companion, x, z) => Object.assign(companion, { x, z }),
      heading: () => null,
    },
    // Whoever arrives or strikes moves on, so note where they were.
    emit: (type, payload) => events.push({ type, ...payload, at: payload.companion && { x: payload.companion.x, z: payload.companion.z } }),
  });
  combat.resetCompanions();
  const use = (slot, target) => {
    const reason = combat.blockReason(slot, target);
    if (reason) return reason;
    combat.begin(slot);
    combat.release(slot, target);
    return 'used';
  };
  const learn = (...learned) => {
    kit = resolveKit(heroes, { ...choice, learned });
    combat.kitChanged();
  };
  return { combat, events, hero, kit, learn, state, use };
}

const lost = (enemy) => enemy.maxHp - enemy.hp;
const damageOf = (heroId, slot) => heroes.roster[heroId].abilities[slot].damage;

test('unknown or missing choices still give a playable hero', () => {
  assert.deepEqual(normalizeHeroChoice(heroes), { heroId: 'knight', signatureId: 'whirlwind', learned: [] });
  assert.equal(normalizeHeroChoice(heroes, { heroId: 'constructor' }).heroId, 'knight');
  assert.deepEqual(
    normalizeHeroChoice(heroes, { heroId: 'mage', signatureId: 'whirlwind', learned: ['stampede'] }),
    { heroId: 'mage', signatureId: 'pyroclasm', learned: [] },
  );
});

test("every hero's interrupt stops a cast", () => {
  for (const heroId of Object.keys(heroes.roster)) {
    const caster = foe(0, 3, { pendingEnemyAttack: { kind: 'cast', label: 'DEATH PULSE', interruptible: true } });
    const { events, use } = arena({ heroId }, [caster]);
    assert.equal(use('interrupt', caster), 'used');
    assert.equal(caster.pendingEnemyAttack, null, `${heroId} left the cast running`);
    assert.ok(caster.frozenTimer > 0 || caster.stunTimer > 0, `${heroId} left the caster free to act`);
    assert.equal(events.filter(({ type }) => type === 'interrupted').length, 1);
  }
});

test('abilities refuse when locked, cooling down, out of range, or without a target', () => {
  const near = foe(0, 3);
  const { state, use, combat } = arena({ heroId: 'knight' }, [near, foe(0, 9)], { signatureUnlocked: false });
  assert.equal(use('signature'), 'locked');
  assert.equal(use('attack', null), 'invalid-target');
  assert.equal(use('attack', foe(0, 9)), 'out-of-range');
  assert.equal(use('heal'), 'hp-full');
  assert.equal(use('attack', near), 'used');
  assert.equal(use('attack', near), 'cooldown');
  combat.tick(heroes.roster.knight.abilities.attack.cooldown);
  assert.equal(use('attack', near), 'used');
  state.playerHp = 10;
  assert.equal(use('heal'), 'used');
  assert.equal(state.playerHp, 10 + Math.round(state.playerMaxHp * heroes.heal.healPct));
});

test('without a chosen enemy, an ability goes for a caster, the current enemy, or the closest', () => {
  const [close, far, distant] = [foe(0, 2), foe(0, 4), foe(0, 7)];
  const { combat } = arena({ heroId: 'mage' }, [distant, far, close]);
  assert.equal(combat.pickTarget('attack'), close);
  assert.equal(combat.pickTarget('attack', far), far, 'keeps fighting the same enemy');
  distant.pendingEnemyAttack = { kind: 'cast', label: 'DEATH PULSE', interruptible: true };
  assert.equal(combat.pickTarget('interrupt', far), distant, 'an interrupt is for whoever is casting');
  assert.equal(combat.pickTarget('attack', far), far);
  // An enemy that got away is left for one in reach.
  const { combat: knight } = arena({ heroId: 'knight' }, [distant, close]);
  assert.equal(knight.pickTarget('attack', distant), close);
  assert.equal(knight.pickTarget('attack', { ...distant }), close, 'someone who is not here');
  assert.equal(arena({ heroId: 'knight' }, [far, close]).combat.pickTarget('attack', far), far, 'one step out of reach');
  close.dead = true;
  assert.equal(knight.pickTarget('attack'), distant);
  assert.equal(arena({ heroId: 'knight' }, [close]).combat.pickTarget('attack'), null);
});

test('an ability that hits all around knows when it would hit nobody', () => {
  const [near, far] = [foe(0, 2), foe(0, 7)];
  const { combat } = arena({ heroId: 'knight' }, [near, far]);
  assert.equal(combat.blockReason('signature', near), null);
  assert.equal(combat.blockReason('signature', far), 'out-of-range');
  assert.equal(combat.blockReason('signature', null), null, 'it needs no target');
  assert.equal(combat.reachFor('heal'), null);
});

test('clearing the first room earns key 5 once', () => {
  const only = foe(0, 2, { hp: 1 });
  const { events, use } = arena({ heroId: 'knight' }, [only], { signatureUnlocked: false });
  use('attack', only);
  assert.equal(only.dead, true);
  assert.deepEqual(events.filter(({ type }) => type === 'room-cleared').map(({ signatureEarned }) => signatureEarned), [true]);
  assert.equal(use('signature'), 'used');
});

test('Ward blocks all damage and strengthens hits until it runs out', () => {
  const enemy = foe(0, 2);
  const { combat, state, use } = arena({ heroId: 'knight' }, [enemy]);
  use('guard');
  combat.hurt('hero', 50);
  assert.equal(state.playerHp, state.playerMaxHp);
  use('attack', enemy);
  assert.equal(lost(enemy), Math.round(damageOf('knight', 'attack') * 1.4));
  combat.tick(heroes.roster.knight.abilities.guard.seconds);
  combat.hurt('hero', 50);
  assert.equal(state.playerHp, state.playerMaxHp - 50);
});

test('Knight talents: cleaving, lone targets, and kills that heal', () => {
  const pack = [foe(0, 2), foe(1, 2), foe(-1, 2), foe(0, 3.2)];
  arena(upTo('knight', 'cleaving_edge'), pack).use('attack', pack[0]);
  assert.equal(pack.filter((enemy) => lost(enemy) > 0).length, 3, 'the target and two more');

  const alone = foe(0, 2);
  arena(upTo('knight', 'crushing_blow'), [alone]).use('attack', alone);
  assert.equal(lost(alone), Math.round(damageOf('knight', 'attack') * 1.35));
  const crowded = [foe(0, 2), foe(1, 2)];
  arena(upTo('knight', 'crushing_blow'), crowded).use('attack', crowded[0]);
  assert.equal(lost(crowded[0]), damageOf('knight', 'attack'));

  const weak = foe(0, 2, { hp: 1 });
  const march = arena(upTo('knight', 'executioners_march'), [weak, foe(5, 5)], { playerHp: 50 });
  march.use('attack', weak);
  assert.equal(march.state.playerHp, 62);
  assert.equal(march.combat.moveSpeedMult(), 1.25);
});

test('Mage: fire burns, frost freezes, and Shatter rewards using both', () => {
  const pack = [foe(0, 5), foe(1, 5), foe(6, 5)];
  const fire = arena({ heroId: 'mage', signatureId: 'pyroclasm' }, pack);
  fire.use('signature', pack[0]);
  const blast = lost(pack[1]);
  assert.ok(blast > 0 && lost(pack[2]) === 0, 'only foes inside the blast');
  for (let step = 0; step < 50; step += 1) fire.combat.tickBurns(0.1);
  assert.equal(lost(pack[1]) - blast, 24, 'the burn deals its advertised damage');

  const near = foe(0, 3, { pendingEnemyAttack: { label: 'GRAVE BOLT', interruptible: true } });
  const frost = arena({ heroId: 'mage', signatureId: 'glacialNova' }, [near]);
  frost.use('signature');
  assert.ok(near.frozenTimer > 0 && near.pendingEnemyAttack === null && frost.state.playerBuffTimer > 0);

  const frozen = foe(0, 5, { frozenTimer: 3 });
  arena(upTo('mage', 'shatter'), [frozen]).use('attack', frozen);
  assert.equal(lost(frozen), Math.round(damageOf('mage', 'attack') * 1.5));
});

test('Berserker: stronger when hurt, heals from hits, and Frenzy cuts both ways', () => {
  const front = [foe(0, 2), foe(1.5, 2), foe(0, -2)];
  const healthy = arena({ heroId: 'berserker' }, front);
  healthy.use('attack', front[0]);
  const swing = damageOf('berserker', 'attack');
  assert.deepEqual(front.map(lost), [swing, swing, 0], 'the swing hits the front, not the back');

  const { maxHp, passives, abilities: { guard } } = heroes.roster.berserker;
  const enemy = foe(0, 2);
  const hurt = arena({ heroId: 'berserker' }, [enemy], { playerHp: 15 });
  hurt.use('guard');
  hurt.use('attack', enemy);
  assert.equal(lost(enemy), Math.round(swing * (1 + passives.lowHealthPowerPct * (1 - 15 / maxHp))), 'most of the vitality is missing');
  assert.equal(hurt.state.playerHp, 15 + Math.round(lost(enemy) * guard.lifestealPct));

  const calm = hurt.combat.cooldownFor('attack');
  hurt.use('signature');
  assert.ok(hurt.combat.cooldownFor('attack') < calm * 0.6);
  const before = hurt.state.playerHp;
  hurt.combat.hurt('hero', 4);
  assert.equal(before - hurt.state.playerHp, 5);
});

test('Beastmaster: the wolf bites, the bull is called, and fallen beasts return', () => {
  const enemy = foe(0, 5, { hp: 500, maxHp: 500 });
  const { combat, events, kit, state, use } = arena({ heroId: 'beastmaster' }, [enemy]);
  assert.deepEqual(state.companions.map(({ kind }) => kind), ['wolf']);
  for (let step = 0; step < 60; step += 1) combat.updateCompanions(0.05, [enemy]);
  assert.ok(events.some(({ type, source }) => type === 'enemy-hit' && source === 'companion'));

  const [wolf] = state.companions;
  combat.hurt(wolf, 999);
  assert.equal(isActive(wolf), false);
  assert.equal(state.playerHp, state.playerMaxHp, 'a beast takes its own damage');
  use('signature');
  assert.deepEqual(state.companions.map(({ kind, hp }) => [kind, hp]), [
    ['wolf', kit.companions.wolf.maxHp], ['bull', kit.companions.bull.maxHp],
  ]);
  combat.tick(20);
  use('signature');
  assert.equal(state.companions.length, 2, 'calling again adds no second bull');
});

test('two beasts striking in the same moment kill an enemy once', () => {
  const [weak, other] = [foe(0, 1.2, { hp: 1 }), foe(3, 3)];
  const { combat, events, state, use } = arena({ heroId: 'beastmaster' }, [weak, other]);
  use('signature');
  for (const companion of state.companions) Object.assign(companion, { x: 0, z: 0.2, cooldown: 9, windup: 0.01 });
  combat.updateCompanions(0.05, [weak, other]);
  assert.equal(weak.dead, true);
  assert.equal(events.filter(({ type }) => type === 'enemy-killed').length, 1);
  assert.equal(events.filter(({ type, enemy }) => type === 'enemy-hit' && enemy === weak).length, 1, 'nothing hits a corpse');
});

test('nothing can hit a visiting wolf after it has left', () => {
  const { combat, events, state, use } = arena(upTo('beastmaster', 'stampede'), [foe(0, 5)]);
  use('signature');
  const visitor = state.companions.find(({ remaining }) => remaining !== null);
  for (let step = 0; step < 90; step += 1) combat.updateCompanions(0.1, []);
  assert.equal(isActive(visitor), false, 'an enemy already swinging at it has to miss');
  events.length = 0;
  combat.hurt(visitor, 999);
  assert.deepEqual(events, []);
});

test('a bolt does nothing when a gate closed on its target', () => {
  const target = foe(0, 5);
  let land;
  let open = true;
  const { events, use } = arena({ heroId: 'mage' }, [target], {}, {
    launch: (slot, ability, enemy, arrive) => { land = arrive; }, canReach: () => open,
  });
  use('attack', target);
  open = false;
  land();
  assert.equal(lost(target), 0);
  assert.equal(events.some(({ type }) => type === 'landed'), false);
});

test('talents that change one hit: stronger fire, splashes, finishing blows, and pain', () => {
  const hitWith = (heroId, talentId, slot, enemies, fields) => {
    const { use } = arena(talentId ? upTo(heroId, talentId) : { heroId }, enemies, fields);
    use(slot, enemies[0]);
    return enemies.map(lost);
  };
  const { kit } = arena(upTo('mage', 'firestarter'), []);
  assert.deepEqual([kit.abilities.attack.castWhileMoving, kit.abilities.signature.castWhileMoving], [true, true]);
  const fire = damageOf('mage', 'attack');
  assert.deepEqual(hitWith('mage', 'firestarter', 'attack', [foe(0, 5)]), [Math.round(fire * 1.15)]);
  const warm = Math.round(fire * 1.15);
  assert.deepEqual(hitWith('mage', 'ember_splash', 'attack', [foe(0, 5), foe(1, 5), foe(8, 5)]), [warm, Math.round(fire * 1.15 * 0.6), 0]);

  const axe = damageOf('berserker', 'attack');
  assert.deepEqual(hitWith('berserker', 'finish_them', 'attack', [foe(0, 2, { hp: 90, maxHp: 300 })]), [210 + Math.round(axe * 1.7)]);
  assert.deepEqual(hitWith('berserker', 'blood_price', 'attack', [foe(0, 2)], { playerHp: heroes.roster.berserker.maxHp / 2 }), [Math.round(axe * 1.4)], 'half of 80%');

  const landing = [foe(0, 8), foe(1.5, 8), foe(6, 8)];
  const leap = arena(upTo('berserker', 'vaulting_leap'), landing);
  assert.equal(leap.combat.blockReason('interrupt', landing[0]), null, 'reaches 8.5 m');
  assert.equal(arena({ heroId: 'berserker' }, landing).combat.blockReason('interrupt', landing[0]), 'out-of-range');
  // The rush carries the hero there before the blow lands.
  leap.hero.z = 7;
  leap.combat.release('interrupt', landing[0]);
  const slam = damageOf('berserker', 'interrupt');
  assert.deepEqual(landing.map(lost), [slam, slam, 0]);
});

test('Second Bite: every sixth shot, the beasts strike that enemy too', () => {
  const enemy = foe(0, 5, { hp: 500, maxHp: 500 });
  const { combat, events, use } = arena(upTo('beastmaster', 'second_bite'), [enemy]);
  for (let shot = 0; shot < 12; shot += 1) {
    use('attack', enemy);
    combat.tick(5);
  }
  assert.equal(events.filter(({ label }) => label === 'second-bite').length, 2);
});

test('beasts are tougher on Heroic, by as much as enemies hit harder', () => {
  const hitsToFall = (difficulty) => {
    const { combat, state } = arena({ heroId: 'beastmaster' }, [], { difficulty });
    let hits = 0;
    for (; isActive(state.companions[0]); hits += 1) combat.hurt(state.companions[0], 4);
    return hits;
  };
  assert.equal(hitsToFall('heroic'), hitsToFall('standard'));
});

test('Stampede wolves leave when their time is up and never come back', () => {
  const { combat, state, use } = arena(upTo('beastmaster', 'stampede'), [foe(0, 5)]);
  use('signature');
  assert.equal(state.companions.length, 4);
  for (let step = 0; step < 90; step += 1) combat.updateCompanions(0.1, []);
  assert.equal(state.companions.length, 2);
  combat.roomCleared();
  assert.equal(state.companions.length, 2);
});

test('Shared Healing also works while only the beasts are hurt', () => {
  const { combat, state, use } = arena(upTo('beastmaster', 'shared_healing'), []);
  assert.equal(use('heal'), 'hp-full');
  const [wolf] = state.companions;
  combat.hurt(wolf, 20);
  assert.equal(use('heal'), 'used');
  assert.equal(wolf.hp, wolf.maxHp);
  combat.hurt('hero', 10);
  assert.equal(state.playerHp, state.playerMaxHp - 7);
});

test('enemies attack whoever is closest, without flickering between two at the same distance', () => {
  const hero = { x: 0, z: 0 };
  const wolf = { x: 2, z: 0 };
  const at = (entity) => entity;
  assert.equal(chooseVictim({ x: 5, z: 0 }, [hero, wolf], at), wolf);
  assert.equal(chooseVictim({ x: -1, z: 0 }, [hero, wolf], at), hero);
  assert.equal(chooseVictim({ x: 0.9, z: 0 }, [hero, wolf], at, wolf), wolf, 'keeps its target when it is nearly as close');
  assert.equal(chooseVictim({ x: 0.9, z: 0 }, [hero], at, wolf), hero, 'a fallen target is dropped');
});

test('beasts left in the last room are found, and fallen ones are not dragged along', () => {
  const room = { minX: 0, maxX: 10, minZ: 0, maxZ: 10 };
  const inside = { x: 5, z: 5, down: false };
  const outside = { x: 5, z: 14, down: false };
  const fallen = { x: 5, z: 14, down: true };
  // The gate closes on anyone who is only just through it.
  const inTheGate = { x: 5, z: 9.6, down: false };
  assert.deepEqual(leftBehind([inside, outside, fallen, inTheGate], room, (beast) => beast), [outside, inTheGate]);
});

// --- the skill trees ---------------------------------------------------------

const pass = (combat, seconds) => {
  for (let step = 0; step < Math.round(seconds * 20); step += 1) combat.tick(0.05);
};
const flames = (heroId, skillId, slot, level) => resolveKit(heroes, upTo(heroId, skillId, level)).abilities[slot];

test('kills give experience, levels give points and vitality, and points open the tree from the top', () => {
  const { knight } = heroes.roster;
  const enemies = [foe(0, 2, { hp: 1 }), foe(0, 3, { hp: 1 }), foe(0, 3.2, { hp: 1, calledBy: 'somebody' }), foe(4, 4)];
  const { events, state, use } = arena({ heroId: 'knight' }, enemies, { playerHp: 50 });
  use('attack', enemies[0]);
  state.actionCooldowns.attack = 0;
  assert.equal(state.level, 1);
  use('attack', enemies[1]);
  assert.equal(state.level, 2);
  assert.equal(state.playerHp, 50 + Math.round(state.playerMaxHp * 0.25));
  assert.deepEqual(events.filter(({ type }) => type === 'level-up').map(({ level }) => level), [2]);
  const worth = (difficulty) => experienceFrom(enemies.map((enemy) => ({ ...enemy, dead: true })), { ...WORLD_DATA, difficulty });
  assert.deepEqual([worth('standard'), worth('heroic')], [30, 45], 'whoever was called up teaches nothing');

  const steps = { levels: [10, 30], pointsPerLevel: 2 };
  assert.deepEqual(progressFrom(steps, 20), { experience: 20, level: 2, points: 2, champions: 0, share: 0.5, next: 30 });
  assert.deepEqual([progressFrom(steps, 99).share, progressFrom(steps, 99).next], [1, null]);
  const { points, next } = progressFrom(steps, 20, 2);
  assert.deepEqual([points, next], [4, 30], 'a champion is worth a point, but no level');
  const block = (learned, points, id) => learnBlock(knight, { learned, points }, id);
  assert.equal(block([], 1, 'cleaving_edge'), null);
  assert.equal(block([], 9, 'blade_rush'), 'needs-previous');
  assert.equal(block(['cleaving_edge'], 1, 'blade_rush'), 'no-points');
  assert.deepEqual(normalizeLearned(knight, ['blade_rush', 'riposte', 'iron_skin', 'nonsense']), ['iron_skin']);
  assert.deepEqual(withoutSkill(knight, ['iron_skin', 'cleaving_edge', 'shield_wall'], 'iron_skin'), ['cleaving_edge']);
});

test('a skill has three levels, and the last one of a branch opens once the others are at their highest', () => {
  const { knight } = heroes.roster;
  const block = (learned, points, id) => learnBlock(knight, { learned, points }, id);
  assert.equal(block(['iron_skin'], 1, 'iron_skin'), 'no-points');
  assert.equal(block(['iron_skin'], 2, 'iron_skin'), null, 'one more level of the same');
  assert.equal(block(['iron_skin', 'iron_skin', 'iron_skin'], 9, 'iron_skin'), 'highest-level');
  assert.deepEqual(normalizeLearned(knight, Array(5).fill('iron_skin')), Array(3).fill('iron_skin'));

  const ready = pathTo(knight, 'last_stand').slice(0, -1);
  assert.equal(ready.length, 9);
  assert.equal(block(ready.slice(0, -1), 30, 'last_stand'), 'needs-mastery');
  assert.equal(block(ready, 11, 'last_stand'), 'no-points', 'it costs three');
  assert.equal(block(ready, 12, 'last_stand'), null);
  assert.equal(pointsSpent(knight, pathTo(knight, 'last_stand', 3)), 16);
  assert.equal(nextCost(pathTo(knight, 'last_stand', 3), knight.tree[1].skills[3]), null);

  // One level at a time, and the last skill goes with the first one of them.
  assert.deepEqual(withoutSkill(knight, ['iron_skin', 'shield_wall', 'iron_skin'], 'iron_skin'), ['iron_skin', 'shield_wall']);
  assert.equal(withoutSkill(knight, [...ready, 'last_stand'], 'riposte').length, 8);
  assert.equal(canLearnMore(knight, { learned: ready, points: 9 }), false);
  assert.equal(canLearnMore(knight, { learned: ready, points: 10 }), true, 'in another branch');
});

test('every level of every skill changes what the hero can do', () => {
  for (const [heroId, hero] of Object.entries(heroes.roster)) {
    for (const { id, levels } of hero.tree.flatMap(({ skills }) => skills)) {
      const kits = levels.map((_, index) => resolveKit(heroes, upTo(heroId, id, index + 1)));
      const sheets = kits.map(({ learned, hero: _, ...sheet }) => JSON.stringify(sheet));
      assert.equal(new Set(sheets).size, levels.length, `${id} has a level that changes nothing`);
    }
  }
  assert.equal(flames('knight', 'blade_rush', 'skill1', 3).damage, 70);
  assert.match(flames('knight', 'blade_rush', 'skill1', 3).description, /70 damage/, 'the action bar says so too');
});

test('a run pays for two of the three last skills, and never for all of them', () => {
  const points = (difficulty, { champions, journeys }) => progressOf(planRun(WORLD_DATA, 1).map(({ roomId, profileKey, calledBy }) => {
    const champion = WORLD_DATA.enemyProfiles[profileKey].champion === true;
    const met = journeys.includes(journeyOf(WORLD_DATA.roomBranch, roomId));
    return { profileKey, calledBy, champion, dead: met && (champions || !champion) };
  }), WORLD_DATA, difficulty).points;
  const crypt = ['crypt'];
  const all = ['crypt', 'shore', 'ravenrest'];
  assert.deepEqual([points('standard', { champions: false, journeys: crypt }), points('standard', { champions: true, journeys: crypt })], [22, 25]);
  assert.ok(points('heroic', { champions: true, journeys: crypt }) > points('standard', { champions: true, journeys: crypt }));
  // The last level comes among the dead in Ravenrest, not before.
  assert.ok(points('standard', { champions: false, journeys: all }) > points('standard', { champions: false, journeys: ['crypt', 'shore'] }));
  const most = points('heroic', { champions: true, journeys: all });
  assert.deepEqual([points('standard', { champions: false, journeys: all }), points('standard', { champions: true, journeys: all }), most], [28, 34, 34]);
  for (const hero of Object.values(heroes.roster)) {
    const [first, second, third] = hero.tree.map(({ skills }) => pointsSpent(hero, pathTo(hero, skills.at(-1).id)));
    assert.ok(first + second <= 28, 'two of them, even without a single champion');
    assert.ok(first + second + third > most, 'all three are out of reach');
    assert.equal(pointsLeft(hero, [], most), most);
  }
});

test('the Berserker can take the most, and the Mage and the Beastmaster the least', () => {
  const { knight, mage, berserker, beastmaster } = heroes.roster;
  assert.ok(berserker.maxHp >= knight.maxHp * 1.25);
  assert.ok(knight.maxHp >= Math.max(mage.maxHp, beastmaster.maxHp) * 1.25);
  assert.ok(berserker.maxHp >= mage.maxHp * 2);
});

test('an interrupt breaks a cast and a swing, but not a leap', () => {
  const pending = (attack) => foe(0, 4, { hp: 999, maxHp: 999, pendingEnemyAttack: { label: 'X', remaining: 1, ...attack } });
  const after = (enemy) => {
    const { events, use } = arena({ heroId: 'beastmaster' }, [enemy]);
    assert.equal(use('interrupt', enemy), 'used');
    return [enemy.pendingEnemyAttack === null, events.some(({ type }) => type === 'interrupted')];
  };
  assert.deepEqual(after(pending({ kind: 'cast', interruptible: true })), [true, true]);
  assert.deepEqual(after(pending({ kind: 'melee', interruptible: false })), [true, false]);
  assert.deepEqual(after(pending({ kind: 'cast', interruptible: false })), [false, false], 'it has to be dodged');
});

test('Knight, Blade: a dash cuts everyone on the way, and the whirlwind goes on', () => {
  const row = [foe(0, 5), foe(0.8, 3), foe(3.5, 3), foe(0, 12)];
  const { hero, use } = arena(upTo('knight', 'blade_rush'), row);
  use('skill1', row[0]);
  const { damage } = flames('knight', 'blade_rush', 'skill1');
  assert.deepEqual(row.map(lost), [damage, damage, 0, 0]);
  assert.ok(Math.abs(hero.z - 7.4) < 1e-9, 'the hero ends behind the target');

  const near = foe(0, 3, { hp: 999, maxHp: 999 });
  const storm = arena(upTo('knight', 'endless_whirlwind'), [near]);
  storm.use('signature');
  const once = lost(near);
  storm.hero.x = 1;
  pass(storm.combat, 4);
  const { spin } = flames('knight', 'endless_whirlwind', 'signature');
  assert.equal(lost(near), once + 6 * Math.round(once * spin.pct), 'six more turns, wherever the hero goes');
  assert.deepEqual(storm.state.combat.zones, []);
});

test('Knight, Shield: tougher, drawing every blow, striking back, and refusing to fall', () => {
  const attacker = foe(0, 2);
  const { learn, state } = arena({ heroId: 'knight' }, [attacker], { playerHp: 100 });
  const { maxHp } = heroes.roster.knight;
  const tough = Math.round(maxHp * 1.2);
  learn('iron_skin');
  assert.deepEqual([state.playerHp, state.playerMaxHp], [100 + tough - maxHp, tough]);
  learn();
  assert.deepEqual([state.playerHp, state.playerMaxHp], [100, maxHp], 'taking it back must not heal');

  const wall = arena(upTo('knight', 'riposte'), [attacker]);
  wall.state.companions.push({ kind: 'wolf', down: false });
  assert.equal(wall.combat.victimsFor(attacker).length, 2);
  wall.use('skill2');
  assert.deepEqual(wall.combat.victimsFor(attacker), ['hero']);
  assert.equal(wall.combat.victimsFor(foe(0, 20)).length, 2, 'too far away to notice');
  wall.combat.hurt('hero', 50, { attacker });
  assert.equal(wall.state.playerMaxHp - wall.state.playerHp, 20);
  assert.equal(lost(attacker), 32, 'riposte');

  for (const [level, share] of [[1, 0], [2, 0.3], [3, 0.6]]) {
    const stand = arena(upTo('knight', 'last_stand', level), [attacker]);
    stand.combat.hurt('hero', 9999, { attacker });
    assert.equal(stand.state.playerHp, Math.max(1, Math.round(stand.state.playerMaxHp * share)), `level ${level}`);
    assert.equal(stand.state.playerBuffTimer, 2 + level);
    pass(stand.combat, 6);
    assert.equal(stand.events.some(({ type }) => type === 'hero-down'), false);
    stand.combat.hurt('hero', 9999);
    assert.equal(stand.events.some(({ type }) => type === 'hero-down'), true, 'once per room');
  }
});

test('whoever fell does not strike back, and cannot fall twice', () => {
  // One blow from death, next to an enemy whose fall would bring a level.
  const attacker = foe(0, 1.5, { hp: 1 });
  const other = foe(0, 9, { dead: true });
  const { combat, events, state, use } = arena(upTo('knight', 'riposte'), [attacker, other], { playerHp: 3 });
  use('skill2');
  combat.hurt('hero', 999, { attacker });
  combat.hurt('hero', 999, { attacker });
  assert.equal(state.playerHp, 0);
  assert.equal(attacker.dead, false);
  assert.deepEqual(['hero-hit', 'hero-down', 'riposte'].map((name) => events.filter(({ type }) => type === name).length), [1, 1, 0]);
});

// The bell can take a skill back at any moment, also while it is at work.
test('nothing that a skill started outlives it', () => {
  const left = (events) => events.filter(({ type }) => type === 'zone-over').length;
  const wall = arena(upTo('knight', 'shield_wall'), [foe(0, 2)]);
  wall.use('skill2');
  wall.learn();
  assert.equal(wall.state.combat.wall, 0);
  wall.combat.hurt('hero', 10, { attacker: foe(0, 2) });
  assert.equal(wall.use('attack', foe(0, 2)), 'used');
  // A wind-up that was under way comes to nothing.
  wall.combat.release('skill2', null);
  assert.equal(wall.state.combat.wall, 0);

  const spin = arena(upTo('knight', 'endless_whirlwind'), [foe(0, 1.5, { hp: 9999, maxHp: 9999 })]);
  spin.use('signature');
  assert.equal(spin.state.combat.zones.length, 1);
  spin.learn();
  assert.deepEqual([spin.state.combat.zones.length, left(spin.events)], [0, 1]);

  const dummy = () => foe(0, 5, { hp: 9999, maxHp: 9999 });
  for (const [heroId, skill, slot] of [
    ['mage', 'meteor_shower', 'signature'], ['mage', 'flame_wall', 'skill1'], ['mage', 'blizzard', 'skill2'],
    ['berserker', 'aftershock', 'skill3'], ['berserker', 'thrown_axe', 'skill2'], ['knight', 'war_banner', 'skill3'],
  ]) {
    const enemy = dummy();
    const { combat, events, learn, state, use } = arena(upTo(heroId, skill), [enemy]);
    assert.equal(use(slot, enemy), 'used', skill);
    if (state.combat.pending.some(({ type }) => type === 'meteor')) pass(combat, 0.4);
    const zones = state.combat.zones.length;
    learn();
    assert.equal(state.combat.pending.length, 0, skill);
    assert.deepEqual([state.combat.zones.length, left(events)], [0, zones], skill);
    const before = enemy.hp;
    pass(combat, 3);
    assert.equal(enemy.hp, before, `${skill} went on`);
  }
});

test('Knight, Banner: a place to fight, and a hammer from above', () => {
  const target = foe(0, 2, { hp: 999, maxHp: 999 });
  const { combat, events, hero, state, use } = arena(upTo('knight', 'war_banner'), [target], { playerHp: 40 });
  const swing = damageOf('knight', 'attack');
  use('skill3');
  assert.equal(lost(target), 0, 'the banner itself hurts nobody yet');
  use('attack', target);
  assert.equal(lost(target), Math.round(swing * 1.3));
  pass(combat, 2);
  assert.ok(state.playerHp > 40);
  hero.x = 9;
  hero.z = 2;
  target.x = 9;
  target.hp = 999;
  use('attack', target);
  assert.equal(lost(target), swing, 'out of its light');

  const around = [foe(0, 3), foe(0, 9)];
  const dawn = arena(upTo('knight', 'hammer_of_dawn'), around);
  dawn.use('skill3');
  assert.equal(lost(around[0]), Math.round(50 * 1.6), 'in the light of a banner at its highest level');
  assert.ok(around[0].stunTimer > 0);
  assert.equal(lost(around[1]), 0);
  assert.equal(dawn.combat.cooldownFor('interrupt'), 4);
  assert.equal(events.filter(({ type }) => type === 'zone').length, 1);
});

test('Mage, Fire: a wall across the way, and meteors that follow', () => {
  // The wall runs from side to side in front of the hero.
  const crowd = [foe(0, 6), foe(3, 6), foe(0, 3), foe(6, 6)];
  const { combat, use } = arena(upTo('mage', 'flame_wall'), crowd);
  use('skill1', crowd[0]);
  pass(combat, 1);
  combat.tickBurns(1);
  assert.ok(lost(crowd[0]) > 0 && crowd[0].burnTimer > 0);
  assert.ok(lost(crowd[1]) > 0);
  assert.deepEqual([lost(crowd[2]), lost(crowd[3])], [0, 0]);

  const far = [foe(0, 6, { hp: 999, maxHp: 999 }), foe(0, 14, { hp: 999, maxHp: 999 })];
  const shower = arena(upTo('mage', 'meteor_shower'), far);
  shower.use('signature', far[0]);
  assert.equal(lost(far[1]), 0);
  pass(shower.combat, 4);
  assert.equal(shower.events.filter(({ type }) => type === 'meteor-landed').length, 5);
  assert.ok(lost(far[1]) > 0, 'they spread out');
});

test('Mage, Frost: a storm that slows, a freeze that spreads, and ice that bursts', () => {
  const pair = [foe(0, 6), foe(1.5, 6)];
  const storm = arena(upTo('mage', 'blizzard'), pair);
  storm.use('skill2', pair[0]);
  pass(storm.combat, 0.6);
  assert.ok(pair.every((enemy) => lost(enemy) > 0 && enemy.slowTimer > 0));

  const group = [foe(0, 6), foe(1.5, 6, { hp: 30, maxHp: 100 }), foe(8, 6)];
  const snap = arena(upTo('mage', 'icy_death'), group);
  snap.use('interrupt', group[0]);
  assert.ok(group[0].frozenTimer > 0 && group[1].frozenTimer > 0);
  assert.equal(group[2].frozenTimer, 0);
  const before = lost(group[0]);
  snap.use('attack', group[1]);
  snap.state.actionCooldowns.attack = 0;
  snap.use('attack', group[1]);
  assert.equal(group[1].dead, true);
  assert.equal(lost(group[0]) - before, 45);

  // One after the other bursts, and the room is cleared once.
  const row = [0, 1.5, 3].map((x) => foe(x, 6, { hp: 1, frozenTimer: 9 }));
  const chain = arena(upTo('mage', 'icy_death'), row);
  chain.use('attack', row[0]);
  assert.ok(row.every(({ dead }) => dead));
  assert.equal(chain.events.filter(({ type }) => type === 'room-cleared').length, 1);
  // Also when someone who was called up is the last to burst.
  const called = [foe(0, 6, { hp: 1, frozenTimer: 9 }), foe(1.5, 6, { hp: 1, frozenTimer: 9, calledBy: 'somebody' })];
  const last = arena(upTo('mage', 'icy_death'), called);
  last.use('attack', called[0]);
  assert.equal(last.events.filter(({ type }) => type === 'room-cleared').length, 1);
});

test('Mage, Arcane: faster, gone in a blink, a ward that bursts, and spells that echo', () => {
  const calm = arena({ heroId: 'mage' }, []).combat.cooldownFor('guard');
  const near = foe(0, 2);
  const { combat, events, hero, state, use } = arena(upTo('mage', 'blink'), [near]);
  assert.ok(Math.abs(combat.cooldownFor('guard') - calm * 0.8) < 1e-9);
  use('skill3');
  assert.ok(Math.abs(hero.z + 6) < 1e-9, 'away from the enemy');
  const [image] = state.companions;
  assert.deepEqual([image.kind, image.x, image.z], ['image', 0, 0]);
  assert.deepEqual(events.find(({ type }) => type === 'companion-up').at, { x: 0, z: 0 }, 'the image appears where the hero was');
  assert.equal(chooseVictim(near, combat.victimsFor(near), (entity) => (entity === 'hero' ? hero : entity)), image);
  for (let step = 0; step < 60; step += 1) combat.updateCompanions(0.1, [near]);
  assert.equal(state.companions.length, 0);
  assert.equal(lost(near), 0, 'an image does not fight');
  assert.ok(events.some(({ type }) => type === 'companion-left'));

  const close = foe(0, 2);
  const ward = arena(upTo('mage', 'unstable_ward'), [close]);
  ward.use('guard');
  pass(ward.combat, 7.9);
  assert.equal(lost(close), 0);
  pass(ward.combat, 0.3);
  assert.equal(lost(close), 40);
  assert.equal(close.z, 5);

  const dummy = foe(0, 5, { hp: 999, maxHp: 999 });
  const echo = arena(upTo('mage', 'echo'), [dummy]);
  for (let cast = 0; cast < 4; cast += 1) {
    echo.use('attack', dummy);
    pass(echo.combat, 2);
  }
  assert.equal(lost(dummy), damageOf('mage', 'attack') * 5);
});

test('Berserker, Rage: a roar, a longer frenzy, and no death within it', () => {
  const crowd = [foe(0, 3, { hp: 999, maxHp: 999 }), foe(0, 5, { hp: 999, maxHp: 999 }), foe(0, 9)];
  const swing = damageOf('berserker', 'attack');
  // Each level is a longer fear and more of the stronger swings.
  for (const [level, seconds, hits, pct] of [[1, 2, 5, 0.4], [2, 3, 7, 0.6], [3, 4, 10, 0.8]]) {
    const near = [foe(0, 3, { hp: 999, maxHp: 999 }), foe(0, 5, { hp: 999, maxHp: 999 }), foe(0, 9)];
    const cry = arena(upTo('berserker', 'war_cry', level), near);
    cry.use('skill1');
    assert.deepEqual(near.map(({ stunTimer }) => stunTimer), [seconds, seconds, 0]);
    const roar = lost(near[0]);
    for (let blow = 0; blow <= hits; blow += 1) {
      cry.use('attack', near[0]);
      cry.state.actionCooldowns.attack = 0;
    }
    assert.equal(lost(near[0]) - roar, hits * Math.round(swing * (1 + pct)) + swing, `${hits} strong swings, then one plain`);
  }
  const { combat, state, use } = arena(upTo('berserker', 'undying_rage'), crowd);
  use('signature');
  const { frenzy } = state.combat;
  crowd[1].hp = 1;
  crowd[1].z = 2;
  state.actionCooldowns.attack = 0;
  use('attack', crowd[1]);
  assert.equal(state.combat.frenzy, frenzy + 6);
  combat.hurt('hero', 9999);
  assert.equal(state.playerHp, 1);
  pass(combat, 14);
  combat.hurt('hero', 9999);
  assert.equal(state.playerHp, 0);
});

test('Berserker, Axe: out and back, all around, and ready again after a kill', () => {
  const row = [foe(0, 6), foe(0, 3), foe(4, 3)];
  const thrown = arena(upTo('berserker', 'thrown_axe'), row);
  thrown.use('skill2', row[0]);
  const { damage } = flames('berserker', 'thrown_axe', 'skill2');
  assert.deepEqual(row.map(lost), [damage, damage, 0]);
  pass(thrown.combat, 1);
  assert.deepEqual(row.map(lost), [damage * 2, damage * 2, 0]);

  const around = [foe(0, 2), foe(0, -2)];
  arena(upTo('berserker', 'full_circle'), around).use('attack', around[0]);
  assert.ok(lost(around[1]) > 0);
  const weak = foe(0, 2, { hp: 1 });
  const rest = arena(upTo('berserker', 'no_rest'), [weak, foe(0, 9)]);
  rest.state.actionCooldowns.skill2 = 9;
  rest.state.actionCooldowns.interrupt = 7;
  rest.use('attack', weak);
  assert.deepEqual([rest.state.actionCooldowns.skill2, rest.state.actionCooldowns.interrupt], [0, 0]);
});

test('Berserker, Earth: a crack that slows, a second quake, and three fires', () => {
  const row = [foe(0, 8), foe(0.5, 3), foe(5, 8)];
  const crack = arena(upTo('berserker', 'earthsplitter'), row);
  crack.use('skill3', row[0]);
  assert.deepEqual(row.map((enemy) => lost(enemy) > 0 && enemy.slowTimer > 0), [true, true, false]);

  const spread = [foe(0, 8), foe(4, 7)];
  const three = arena(upTo('berserker', 'three_fissures'), spread);
  three.use('skill3', spread[0]);
  assert.ok(spread.every((enemy) => lost(enemy) > 0 && enemy.burnTimer > 0));

  const landing = foe(0, 2, { hp: 999, maxHp: 999 });
  const quake = arena(upTo('berserker', 'aftershock'), [landing]);
  quake.use('interrupt', landing);
  const first = lost(landing);
  pass(quake.combat, 0.9);
  assert.equal(lost(landing), first);
  pass(quake.combat, 0.2);
  assert.equal(lost(landing), first + Math.round(first * 1.4));
});

test('Beastmaster, Pack: beasts that leap, and a wolf that grows', () => {
  const target = foe(0, 9, { hp: 999, maxHp: 999 });
  const { combat, learn, state, use } = arena(upTo('beastmaster', 'go_for_the_throat'), [target]);
  const [wolf] = state.companions;
  use('skill1', target);
  assert.equal(lost(target), 8 * 2);
  assert.equal(wolf.z, 9);
  combat.hurt(wolf, 9999);
  state.actionCooldowns.skill1 = 0;
  assert.equal(use('skill1', target), 'no-beasts');
  combat.roomCleared();
  wolf.hp = 24;
  learn(...upTo('beastmaster', 'alpha').learned);
  assert.deepEqual([wolf.hp, wolf.maxHp], [39, 77], 'as hurt as before, but bigger');
  learn(...upTo('beastmaster', 'alpha', 3).learned);
  assert.deepEqual([wolf.hp, wolf.maxHp], [73, 144], 'and bigger still');
});

test('Beastmaster, Forest: thorns that hold three, thicker hides, and a stag that heals', () => {
  const crowd = Array.from({ length: 4 }, (_, index) => foe(index * 0.4, 5));
  const snare = arena(upTo('beastmaster', 'thorn_snare'), crowd);
  snare.use('skill2', crowd[0]);
  assert.equal(crowd.filter(({ stunTimer }) => stunTimer > 3).length, 3);
  pass(snare.combat, 1);
  assert.equal(crowd.filter(({ stunTimer }) => stunTimer > 0).length, 3, 'nobody else is caught later');

  const { combat, learn, state } = arena({ heroId: 'beastmaster' }, [], { playerHp: 50 });
  learn(...upTo('beastmaster', 'forest_guardian').learned);
  assert.deepEqual(state.companions.map(({ kind, maxHp }) => [kind, maxHp]), [['wolf', 48 * 2.5], ['stag', 60 * 2.5]]);
  for (let step = 0; step < 100; step += 1) combat.updateCompanions(0.05, []);
  assert.ok(state.playerHp >= 58, `the stag healed up to ${state.playerHp}`);
  const full = arena(upTo('beastmaster', 'forest_guardian'), []);
  for (let step = 0; step < 100; step += 1) full.combat.updateCompanions(0.05, []);
  assert.equal(full.events.some(({ type }) => type === 'mended'), false, 'nothing to heal');
});

test('Beastmaster, Hunt: farther, raining, through, and marked', () => {
  const target = foe(0, 10, { hp: 999, maxHp: 999 });
  assert.equal(arena(upTo('beastmaster', 'long_shot'), [target]).use('attack', target), 'used');
  const crowd = [foe(0, 6), foe(1, 6), foe(6, 6)];
  const rain = arena(upTo('beastmaster', 'volley'), crowd);
  rain.use('skill3', crowd[0]);
  pass(rain.combat, 3.1);
  assert.equal(lost(crowd[0]), 90);
  assert.equal(lost(crowd[2]), 0);
  assert.ok(crowd[0].stunTimer === 0);

  const row = [foe(0, 5), foe(0, 8), foe(0, 3), foe(3, 8)];
  const shot = arena(upTo('beastmaster', 'piercing_bolt'), row);
  shot.use('attack', row[0]);
  const bolt = damageOf('beastmaster', 'attack') * 1.15;
  assert.deepEqual(row.map(lost), [Math.round(bolt), Math.round(bolt * 0.75), 0, 0]);
  const marked = foe(0, 5);
  const mark = arena(upTo('beastmaster', 'hunters_mark'), [marked]);
  mark.use('attack', marked);
  assert.equal(lost(marked), Math.round(damageOf('beastmaster', 'attack') * 1.7), 'a long shot at its highest level, and the mark');
  assert.ok(mark.events.some(({ type }) => type === 'marked'));
});

// Skills change each other's abilities and beasts, so what works alone can break
// together: a stag that only heals once joined in a bite and dealt NaN damage.
for (const [heroId, hero] of Object.entries(heroes.roster)) {
  for (const { id: signatureId } of hero.signatures) {
    test(`everything the ${hero.name} can learn works together with ${signatureId}`, () => {
      const learned = hero.tree.flatMap(({ skills }) => skills.flatMap(({ id, levels }) => levels.map(() => id)));
      const enemies = [
        foe(0, 2), foe(1, 3), foe(-2, 3, { hp: 5000, maxHp: 5000 }), foe(2, 4, { hp: 5000, maxHp: 5000 }),
        foe(0, 5, { hp: 9000, maxHp: 9000, boss: true }),
      ];
      const { combat, events, state, use } = arena({ heroId, signatureId, learned }, enemies, { playerHp: 60 });
      const used = new Set();
      for (let step = 0; step < 900; step += 1) {
        const target = enemies.find(({ dead }) => !dead);
        const slot = ABILITY_SLOTS[step % ABILITY_SLOTS.length];
        if (use(slot, target) === 'used') used.add(slot);
        if (step % 50 === 0) combat.hurt('hero', 20, { attacker: target });
        pass(combat, 0.05);
        combat.updateCompanions(0.05, enemies.filter(({ dead }) => !dead));
        for (const { hp } of [...enemies, ...state.companions]) assert.ok(Number.isFinite(hp), `after ${slot} someone has ${hp} health`);
        assert.ok(Number.isFinite(state.playerHp));
      }
      assert.deepEqual([...used].sort(), [...ABILITY_SLOTS].sort());
      for (const { type, amount } of events) assert.ok(amount === undefined || Number.isFinite(amount), `${type} of ${amount}`);
    });
  }
}
