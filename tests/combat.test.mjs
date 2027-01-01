import { strict as assert } from 'node:assert';
import test from 'node:test';

import {
  chooseVictim, createCompanion, isActive, leftBehind, stepCompanions,
} from '../src/game/companions.js';
import { DRAFT_HEAL_PCT } from '../src/game/gear.js';
import { ABILITY_SLOTS, normalizeHeroChoice } from '../src/game/heroes.js';
import { VERSION_LEVEL, levelsUpTo, normalizeLearned } from '../src/game/skill-tree.js';
import { mostFromOneBlow } from '../src/game/world-rules.js';
import {
  arena, damageOf, foe, heroes, lost, upTo,
} from './support/arena.mjs';

test('unknown or missing choices still give a playable hero', () => {
  assert.deepEqual(normalizeHeroChoice(heroes), { heroId: 'knight', learned: [], ultimateId: null });
  assert.equal(normalizeHeroChoice(heroes, { heroId: 'constructor' }).heroId, 'knight');
  assert.deepEqual(
    normalizeHeroChoice(heroes, { heroId: 'mage', learned: ['stampede', 'triple_bolt'], ultimateId: 'angel' }),
    { heroId: 'mage', learned: ['triple_bolt'], ultimateId: null },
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
  assert.equal(use('attack', near), 'used');
  assert.equal(use('attack', near), 'cooldown');
  combat.tick(heroes.roster.knight.abilities.attack.cooldown);
  assert.equal(use('attack', near), 'used');
  assert.equal(use('extra'), 'not-learned');
  assert.equal(state.playerHp, state.playerMaxHp);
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
  assert.equal(combat.reachFor('interrupt') > 0, true);
});

test('clearing the first room earns key 3 once', () => {
  const only = foe(0, 2, { hp: 1 });
  const { events, use } = arena({ heroId: 'knight' }, [only], { signatureUnlocked: false });
  use('attack', only);
  assert.equal(only.dead, true);
  assert.deepEqual(events.filter(({ type }) => type === 'room-cleared').map(({ signatureEarned }) => signatureEarned), [true]);
  assert.equal(use('signature'), 'used');
});

test('a Mage heals by a share of all their health, and only a few heroes have a key 4 of their own', () => {
  const { abilities: { extra }, maxHp } = heroes.roster.mage;
  const healedAt = (level) => {
    const { state, use } = arena({ heroId: 'mage', level }, [], { playerHp: 10 });
    assert.equal(use('extra'), 'used');
    assert.equal(state.playerHp, 10 + Math.round(state.playerMaxHp * extra.healPct));
    return state.playerHp - 10;
  };
  assert.equal(healedAt(1), Math.round(maxHp * extra.healPct));
  assert.ok(healedAt(20) > healedAt(1) * 1.5, 'it grows with the health');
  const { use } = arena({ heroId: 'mage' }, []);
  assert.equal(use('extra'), 'hp-full', 'and is never wasted');
  const own = Object.entries(heroes.roster).filter(([, { abilities }]) => abilities.extra).map(([heroId, { abilities }]) => [heroId, abilities.extra.name]);
  assert.deepEqual(own.sort(), [['berserker', 'Bloodthirst'], ['druid', 'Healing Grove'], ['mage', 'Heal']]);
});

test('Berserker: stronger when hurt, heals from hits, and Frenzy cuts both ways', () => {
  const front = [foe(0, 2), foe(1.5, 2), foe(0, -2)];
  const healthy = arena({ heroId: 'berserker' }, front);
  healthy.use('attack', front[0]);
  const swing = damageOf('berserker', 'attack');
  assert.deepEqual(front.map(lost), [swing, swing, 0], 'the swing hits the front, not the back');

  const { maxHp, passives, abilities: { extra } } = heroes.roster.berserker;
  const enemy = foe(0, 2);
  const hurt = arena({ heroId: 'berserker' }, [enemy], { playerHp: 15 });
  hurt.use('extra');
  hurt.use('attack', enemy);
  assert.equal(lost(enemy), Math.round(swing * (1 + passives.lowHealthPowerPct * (1 - 15 / maxHp))), 'most of the vitality is missing');
  assert.equal(hurt.state.playerHp, 15 + Math.round(lost(enemy) * extra.lifestealPct));

  const calm = hurt.combat.cooldownFor('attack');
  hurt.use('signature');
  assert.ok(hurt.combat.cooldownFor('attack') < calm * 0.6);
  const before = hurt.state.playerHp;
  hurt.combat.hurt('hero', 4);
  assert.equal(before - hurt.state.playerHp, 5);
});

test('Beastmaster: the wolf bites, more of them are called, and fallen beasts return', () => {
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
  const { count } = kit.abilities.signature.extraBeasts;
  assert.deepEqual(state.companions.map(({ kind, hp }) => [kind, hp]), Array(count + 1).fill(['wolf', kit.companions.wolf.maxHp]));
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
  const { combat, events, state, use } = arena({ heroId: 'beastmaster' }, [foe(0, 5)]);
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

test('beasts have the same health on Heroic, so they fall sooner where enemies hit harder', () => {
  const wolfOn = (difficulty) => {
    const { combat, state: { companions: [wolf] } } = arena({ heroId: 'beastmaster' }, [], { difficulty });
    const { maxHp } = wolf;
    let blows = 0;
    for (; isActive(wolf); blows += 1) combat.hurt(wolf, 2);
    return { maxHp, blows };
  };
  const [standard, heroic] = [wolfOn('standard'), wolfOn('heroic')];
  assert.equal(heroic.maxHp, standard.maxHp);
  assert.ok(heroic.blows < standard.blows);
});

test('a draft gives the hero and every beast that stands the same share of their health', () => {
  const { combat, state } = arena({ heroId: 'beastmaster' }, [], { drafts: 3 });
  assert.equal(combat.drinkDraft('Draft'), 'hp-full');
  const beast = state.companions[0];
  beast.hp = 1;
  assert.equal(combat.isSomeoneHurt(), true);
  assert.equal(combat.drinkDraft('Draft'), null, 'worth it for a beast alone');
  assert.ok(Math.abs(beast.hp - 1 - beast.maxHp * DRAFT_HEAL_PCT) <= 1);
  state.playerHp = 1;
  state.playerMaxHp = 400;
  combat.drinkDraft('Draft');
  assert.equal(state.playerHp, 1 + 400 * DRAFT_HEAL_PCT);
});

test('an enemy grown with the hero hits the hero harder, but not a beast', () => {
  const lostTo = (fury, victimOf, boss = false) => {
    const attacker = foe(1, 0, { fury, boss });
    const { combat, state } = arena({ heroId: 'beastmaster' }, [attacker]);
    const victim = victimOf(state);
    const health = () => (victim === 'hero' ? state.playerHp : victim.hp);
    const before = health();
    combat.hurt(victim, 10, { attacker });
    return before - health();
  };
  assert.deepEqual([1, 1.5].map((fury) => lostTo(fury, () => 'hero')), [10, 15]);
  // Not even the strongest takes everything at once.
  const { playerMaxHp } = arena({ heroId: 'beastmaster' }, []).state;
  for (const boss of [false, true]) assert.equal(lostTo(50, () => 'hero', boss), Math.round(playerMaxHp * mostFromOneBlow({ boss })));
  assert.deepEqual([1, 2.5].map((fury) => lostTo(fury, ({ companions }) => companions[0])), [10, 10]);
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

test('a wolf keeps biting whoever stands still, wherever that is', () => {
  for (const [x, z] of [[0, 7], [3.7, 5.3], [-29.3, 41.7]]) {
    const enemy = foe(x, z, { hp: 9999, maxHp: 9999, awake: true });
    const { events, hero, kit, pass, state } = arena({ heroId: 'beastmaster' }, [enemy]);
    for (const body of [hero, ...state.companions]) Object.assign(body, { x: x - 2, z: z - 6 });
    pass(20);
    const bites = events.filter(({ type, source }) => type === 'enemy-hit' && source === 'companion');
    assert.ok(bites.length >= (20 / kit.companions.wolf.attackCooldown) * 0.8, `${bites.length} bites at (${x}, ${z})`);
  }
});

test('a wolf in a fight goes back to nobody: it chases far, and leaps over what is in its way', () => {
  const { companions: definitions } = arena({ heroId: 'beastmaster' }, []).kit;
  const walk = ({ from, foes, isBlocked }) => {
    const wolf = Object.assign(createCompanion('wolf', definitions.wolf), from);
    const seen = [];
    const host = {
      positionOf: (entity) => entity,
      move(companion, dx, dz) {
        if (isBlocked) return 0;
        companion.x += dx;
        companion.z += dz;
        return Math.hypot(dx, dz);
      },
      act() {}, strike() {}, someoneHurt: () => false,
      leap: (companion, target) => { seen.push('leap'); Object.assign(companion, { x: target.x, z: target.z - 1 }); },
      warp: (companion) => { seen.push('warp'); Object.assign(companion, { x: 0, z: 0 }); },
    };
    for (let step = 0; step < 60; step += 1) {
      stepCompanions({ companions: [wolf], definitions, delta: 0.05, heroPosition: { x: 0, z: 0 }, focus: null, foes, host });
    }
    return seen;
  };
  const enemy = { x: 0, z: 10 };
  assert.deepEqual(walk({ from: { x: 0, z: 13 }, foes: [enemy] }), []);
  assert.deepEqual(walk({ from: { x: 0, z: 3 }, foes: [enemy], isBlocked: true }), ['leap']);
  assert.deepEqual(walk({ from: { x: 0, z: 13 }, foes: [] }), ['warp'], 'with nobody left to fight');
});

test('a soldier with a wall in the way fights from where it is', () => {
  const { companions: definitions } = arena(upTo('knight', 'reinforcement'), []).kit;
  const soldier = Object.assign(createCompanion('soldier', definitions.soldier), { x: 0, z: 8.5 });
  const enemy = { x: 0, z: 10 };
  const seen = [];
  const host = {
    positionOf: (entity) => entity, move: () => 0, act() {}, someoneHurt: () => false, strike: () => seen.push('strike'), leap: () => seen.push('leap'),
  };
  for (let step = 0; step < 100; step += 1) {
    stepCompanions({ companions: [soldier], definitions, delta: 0.05, heroPosition: { x: 0, z: 0 }, focus: null, foes: [enemy], host });
  }
  assert.ok(seen.length >= 3 && !seen.includes('leap'), seen.join());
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

test('whoever fell does not strike back, and cannot fall twice', () => {
  // One blow from death, next to an enemy whose fall would bring a level.
  const attacker = foe(0, 1.5, { hp: 1 });
  const other = foe(0, 9, { dead: true });
  const { combat, events, state, use } = arena({ heroId: 'knight', learned: [...upTo('knight', 'thick_plates', 2).learned, 'parry'] }, [attacker, other], { playerHp: 3 });
  assert.equal(use('interrupt', attacker), 'used');
  Object.assign(attacker, { hp: 1, dead: false });
  combat.hurt('hero', 999, { attacker });
  combat.hurt('hero', 999, { attacker });
  assert.equal(state.playerHp, 0);
  assert.equal(attacker.dead, false);
  assert.deepEqual(['hero-hit', 'hero-down', 'parried'].map((name) => events.filter(({ type }) => type === name).length), [1, 1, 0]);
});


// Whatever a skill put on the floor, in the air, or on the hero goes with it, also
// while it is at work.
test('nothing that a skill started outlives it', () => {
  for (const [heroId, entry, slot] of [
    ['mage', 'dragon_breath', 'skill1'], ['mage', 'blizzard.polar_night', 'skill2'], ['mage', 'tomorrow', 'skill3'],
    ['mage', 'burning_ground', 'attack'], ['mage', 'meteor', 'attack'], ['mage', 'fire_spirit', 'attack'], ['mage', 'chain_frost', 'skill4'], ['mage', 'brittle.splinters', 'attack'], ['mage', 'echo.every_other', 'attack'],
    ['berserker', 'go_mad.twenty', 'skill1'], ['berserker', 'axe_frenzy.no_end', 'skill2'], ['berserker', 'boulder.fire_rock', 'skill3'],
    ['knight', 'three_stabs.six_stabs', 'attack'], ['knight', 'consecrate', 'attack'], ['knight', 'iron_giant', 'skill2'], ['knight', 'hammer_of_light', 'attack'], ['knight', 'sanctuary.cathedral', 'skill3'],
    ['beastmaster', 'the_alpha', 'skill1'], ['beastmaster', 'stampede.and_back', 'attack'],
    ['beastmaster', 'storm_ray', 'skill2'], ['beastmaster', 'stun_ray', 'attack'], ['beastmaster', 'thunder_trident.sea_gods_own', 'attack'], ['beastmaster', 'hop_back', 'attack'],
  ]) {
    const enemy = foe(0, 2, { hp: 1e6, maxHp: 1e6 });
    const {
      combat, count, kit, learn, state, use,
    } = arena(upTo(heroId, entry), [enemy]);
    // The move that this skill is about.
    state.combat.step = Math.max(0, kit.chain.findLastIndex(({ flurry, holy, kind, scorch }) => (
      flurry || holy || scorch || ['hammer', 'meteor', 'stampede', 'sharkBite', 'bigBolt'].includes(kind))));
    assert.equal(use(slot, enemy), 'used', entry);
    const zones = state.combat.zones.length;
    const over = count('zone-over');
    learn();
    assert.deepEqual([state.combat.pending.length, state.combat.zones.length, count('zone-over') - over], [0, 0, zones], entry);
    const before = enemy.hp;
    for (let step = 0; step < 60; step += 1) combat.tick(0.05);
    assert.equal(enemy.hp, before, `${entry} went on`);
  }
  const giant = arena(upTo('knight', 'iron_giant'), [foe(0, 2)]);
  assert.equal(giant.use('skill2'), 'used');
  assert.ok(giant.state.combat.giant > 0);
  giant.learn();
  assert.equal(giant.state.combat.giant, 0);
  // A wind-up that was under way comes to nothing.
  giant.combat.release('skill2', null);
  assert.equal(giant.state.combat.giant, 0);
});

// Skills change each other's abilities and beasts, so what works alone can break
// together: a stag that only heals once joined in a bite and dealt NaN damage.
for (const [heroId, hero] of Object.entries(heroes.roster)) {
  for (const branch of hero.tree) {
    for (const version of [0, 1]) {
      test(`everything the ${hero.name} can learn works together: ${branch.name}, version ${version + 1}`, () => {
        const wanted = [branch, ...hero.tree.filter((other) => other !== branch)]
          .flatMap(({ skills }) => skills.flatMap((skill) => levelsUpTo(skill, VERSION_LEVEL, skill.versions[version])));
        // An animal comes along with everything that the human knows.
        const animal = branch.forms?.[version].body;
        const forms = animal ? branch.forms.slice(0, version + 1).flatMap(({ body, cost }) => Array(cost).fill(body)) : [];
        const learned = normalizeLearned(hero, [...forms, ...wanted]);
        const enemies = [
          foe(0, 2), foe(1, 3), foe(-2, 3, { hp: 5000, maxHp: 5000 }), foe(2, 4, { hp: 5000, maxHp: 5000 }),
          foe(0, 5, { hp: 1e5, maxHp: 1e5, boss: true }),
        ];
        const {
          combat, events, kit, pass, state, use,
        } = arena({
          heroId, learned, animal, ultimateId: branch.ultimate.id, level: 30,
        }, enemies, { playerHp: 60 });
        const used = new Set();
        for (let step = 0; step < 900; step += 1) {
          const target = enemies.find(({ dead }) => !dead);
          const slot = ABILITY_SLOTS[step % ABILITY_SLOTS.length];
          if (slot === 'ultimate' && step % 90 === 89) state.combat.charge = 1;
          // Some are never hurt for long.
          if (slot === 'extra') state.playerHp = Math.min(state.playerHp, state.playerMaxHp - 1);
          if (use(slot, target) === 'used') used.add(slot);
          if (step % 50 === 0) combat.hurt('hero', 20, { attacker: target });
          pass(0.05);
          for (const { hp } of [...enemies, ...state.companions]) assert.ok(Number.isFinite(hp), `after ${slot} someone has ${hp} health`);
          assert.ok(Number.isFinite(state.playerHp));
        }
        assert.ok(learned.includes(animal ?? branch.skills.at(-1).id));
        assert.deepEqual([...used].sort(), Object.keys(kit.abilities).sort());
        for (const { type, amount } of events) assert.ok(amount === undefined || Number.isFinite(amount), `${type} of ${amount}`);
      });
    }
  }
}
