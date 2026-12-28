import { strict as assert } from 'node:assert';
import test from 'node:test';

import { createCombat, createCombatState } from '../src/game/combat.js';
import { chooseVictim, isActive, leftBehind } from '../src/game/companions.js';
import { ABILITY_SLOTS, normalizeHeroChoice, resolveKit } from '../src/game/heroes.js';
import { WORLD_DATA } from '../src/world-data.js';

const { heroes } = WORLD_DATA;

function foe(x, z, fields = {}) {
  return {
    x, z, hp: 100, maxHp: 100, dead: false, awake: false, roomId: 'room', profileKey: 'guard',
    frozenTimer: 0, stunTimer: 0, burnTimer: 0, burnDps: 0, burnTickAccum: 0, burnCarry: 0,
    pendingEnemyAttack: null, ...fields,
  };
}

// One hero at the origin facing the given foes. Bolts land at once.
// `launch` and `canReach` stand in for bolts in flight and closed gates.
function arena(choice, enemies, fields = {}, { launch = (slot, ability, target, arrive) => arrive(), canReach = () => true } = {}) {
  const kit = resolveKit(heroes, choice);
  const state = {
    playerHp: kit.hero.maxHp,
    playerMaxHp: kit.hero.maxHp,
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
    emit: (type, payload) => events.push({ type, ...payload }),
  });
  combat.resetCompanions();
  const use = (slot, target) => {
    const reason = combat.blockReason(slot, target);
    if (reason) return reason;
    combat.begin(slot);
    combat.release(slot, target);
    return 'used';
  };
  return { combat, events, hero, kit, state, use };
}

const lost = (enemy) => enemy.maxHp - enemy.hp;
const damageOf = (heroId, slot) => heroes.roster[heroId].abilities[slot].damage;

test('unknown or missing choices still give a playable hero', () => {
  assert.deepEqual(normalizeHeroChoice(heroes), { heroId: 'knight', signatureId: 'whirlwind', talentId: null });
  assert.equal(normalizeHeroChoice(heroes, { heroId: 'constructor' }).heroId, 'knight');
  assert.deepEqual(
    normalizeHeroChoice(heroes, { heroId: 'mage', signatureId: 'whirlwind', talentId: 'stampede' }),
    { heroId: 'mage', signatureId: 'pyroclasm', talentId: null },
  );
});

test("every hero's interrupt stops a cast", () => {
  for (const heroId of Object.keys(heroes.roster)) {
    const caster = foe(0, 3, { pendingEnemyAttack: { kind: 'ground', label: 'DEATH PULSE', interruptible: true } });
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
  distant.pendingEnemyAttack = { kind: 'ground', label: 'DEATH PULSE' };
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

test('clearing the first room earns key 6 once', () => {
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
  arena({ heroId: 'knight', talentId: 'cleaving_edge' }, pack).use('attack', pack[0]);
  assert.equal(pack.filter((enemy) => lost(enemy) > 0).length, 3, 'the target and two more');

  const alone = foe(0, 2);
  arena({ heroId: 'knight', talentId: 'crushing_blow' }, [alone]).use('attack', alone);
  assert.equal(lost(alone), Math.round(damageOf('knight', 'attack') * 1.35));
  const crowded = [foe(0, 2), foe(1, 2)];
  arena({ heroId: 'knight', talentId: 'crushing_blow' }, crowded).use('attack', crowded[0]);
  assert.equal(lost(crowded[0]), damageOf('knight', 'attack'));

  const weak = foe(0, 2, { hp: 1 });
  const march = arena({ heroId: 'knight', talentId: 'executioners_march' }, [weak, foe(5, 5)], { playerHp: 50 });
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
  arena({ heroId: 'mage', talentId: 'shatter' }, [frozen]).use('attack', frozen);
  assert.equal(lost(frozen), Math.round(damageOf('mage', 'attack') * 1.5));
});

test('Berserker: stronger when hurt, heals from hits, and Frenzy cuts both ways', () => {
  const front = [foe(0, 2), foe(1.5, 2), foe(0, -2)];
  const healthy = arena({ heroId: 'berserker' }, front);
  healthy.use('attack', front[0]);
  const swing = damageOf('berserker', 'attack');
  assert.deepEqual(front.map(lost), [swing, swing, 0], 'the swing hits the front, not the back');

  const enemy = foe(0, 2);
  const hurt = arena({ heroId: 'berserker' }, [enemy], { playerHp: 13 });
  hurt.use('guard');
  hurt.use('attack', enemy);
  assert.equal(lost(enemy), Math.round(swing * 1.36), '90% of 130 vitality missing');
  assert.equal(hurt.state.playerHp, 13 + Math.round(lost(enemy) * 0.25));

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
  const { combat, events, state, use } = arena({ heroId: 'beastmaster', talentId: 'stampede' }, [foe(0, 5)]);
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
    const { use } = arena({ heroId, talentId }, enemies, fields);
    use(slot, enemies[0]);
    return enemies.map(lost);
  };
  const { kit } = arena({ heroId: 'mage', talentId: 'firestarter' }, []);
  assert.deepEqual([kit.abilities.attack.castWhileMoving, kit.abilities.signature.castWhileMoving], [true, true]);
  const fire = damageOf('mage', 'attack');
  assert.deepEqual(hitWith('mage', 'firestarter', 'attack', [foe(0, 5)]), [Math.round(fire * 1.15)]);
  assert.deepEqual(hitWith('mage', 'ember_splash', 'attack', [foe(0, 5), foe(1, 5), foe(8, 5)]), [fire, Math.round(fire * 0.6), 0]);

  const axe = damageOf('berserker', 'attack');
  assert.deepEqual(hitWith('berserker', 'finish_them', 'attack', [foe(0, 2, { hp: 90, maxHp: 300 })]), [210 + Math.round(axe * 1.7)]);
  assert.deepEqual(hitWith('berserker', 'blood_price', 'attack', [foe(0, 2)], { playerHp: 65 }), [Math.round(axe * 1.4)], 'half of 80%');

  const landing = [foe(0, 8), foe(1.5, 8), foe(6, 8)];
  const leap = arena({ heroId: 'berserker', talentId: 'vaulting_leap' }, landing);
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
  const { combat, events, use } = arena({ heroId: 'beastmaster', talentId: 'second_bite' }, [enemy]);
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
  const { combat, state, use } = arena({ heroId: 'beastmaster', talentId: 'stampede' }, [foe(0, 5)]);
  use('signature');
  assert.equal(state.companions.length, 4);
  for (let step = 0; step < 90; step += 1) combat.updateCompanions(0.1, []);
  assert.equal(state.companions.length, 2);
  combat.roomCleared();
  assert.equal(state.companions.length, 2);
});

test('Shared Healing also works while only the beasts are hurt', () => {
  const { combat, state, use } = arena({ heroId: 'beastmaster', talentId: 'shared_healing' }, []);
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
