// What the first row of the Berserker does on all three ways to fight. The numbers come
// from data/heroes, so tuning one never needs a change here.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { createCombatShow } from '../src/effects/combat-show.js';
import { skillText } from '../src/game/heroes.js';
import { findSkill, normalizeLearned, skillAs } from '../src/game/skill-tree.js';
import {
  arena, foe, heroes, lost,
} from './support/arena.mjs';

const hero = heroes.roster.berserker;
const [BLOOD, THROWER, SHAKER] = hero.tree;
const tank = (x, z, fields) => foe(x, z, { hp: 1e6, maxHp: 1e6, ...fields });
const near = (value, wanted, message) => assert.ok(Math.abs(value - wanted) <= 1, `${message ?? 'got'} ${value} instead of ${wanted}`);
const three = (id, version) => [id, id, `${id}.${version}`];

// Enough in one way to fight that it leads, without anything that changes a blow.
const LEAD = {
  Blood: [...three('thick_blood', 'ox')],
  Thrower: [...three('strong_catch', 'iron_grip')],
  Earthshaker: [...three('skull_bash', 'skull_breaker')],
};
const choice = (way, ...entries) => {
  const learned = [...LEAD[way], ...entries];
  assert.deepEqual(normalizeLearned(hero, learned), learned, 'nothing that cannot be learned');
  return { heroId: 'berserker', learned };
};
const plainOf = (way) => ({
  Blood: ['thick_blood'], Thrower: ['strong_catch'], Earthshaker: ['rock_hard'],
}[way]);
const start = (way, entries, enemies, fields, options) => arena(
  entries.length > 0 ? choice(way, ...entries) : { heroId: 'berserker', learned: plainOf(way) }, enemies, fields, options,
);

function swing(fight, target) {
  fight.state.actionCooldowns.attack = 0;
  assert.equal(fight.use('attack', target), 'used');
}
// Sets out on the move with this id.
function press(fight, target, id) {
  fight.state.combat.step = fight.kit.chain.findIndex((move) => move.id === id);
  assert.ok(fight.state.combat.step >= 0, id);
  swing(fight, target);
}
const blows = (fight, enemy) => fight.events.filter((event) => event.type === 'enemy-hit' && event.enemy === enemy).map(({ amount }) => amount);

test('every skill of the first row says something new at each level, on every way to fight', () => {
  for (const id of ['heavy_cuts', 'iron_arm', 'skull_splitter', 'strong_catch', 'skull_bash', 'rock_hard', 'head_start']) {
    const skill = findSkill(hero, id);
    for (const way of [BLOOD, THROWER, SHAKER]) {
      const one = skillAs(skill, way);
      const texts = [1, 2].map((level) => skillText(heroes, hero, one, { level }))
        .concat(one.versions.map((version) => skillText(heroes, hero, one, { level: 3, version })));
      assert.equal(new Set(texts).size, 4, `${id} ${way.name}: ${texts.join(' | ')}`);
      assert.ok(texts.every((text) => !/[{}]/.test(text)), `${id}: ${texts.join(' | ')}`);
    }
  }
});

test('Iron Arm and Heavy Finish: before the third press and with it, and never both', () => {
  const damage = (way, entries, id) => {
    const enemy = tank(0, 2);
    const fight = start(way, entries, [enemy]);
    press(fight, enemy, id);
    fight.pass(0.5);
    return { amount: blows(fight, enemy)[0], fight };
  };
  for (const [way, before, third] of [['Blood', 'cut1', 'bloodfeast'], ['Thrower', 'throw1', null], ['Earthshaker', 'bash1', 'jump']]) {
    const plain = damage(way, ['fed'], before).amount;
    const arm = damage(way, ['iron_arm'], before);
    near(arm.amount, plain * (1 + arm.fight.kit.passives.opening.damagePct), way);
    assert.equal(damage(way, ['heavy_cuts'], before).amount, plain, `${way}: Heavy Finish waits`);
    if (!third) continue;
    const ender = damage(way, ['fed'], third).amount;
    const finish = damage(way, ['heavy_cuts'], third);
    near(finish.amount, ender * (1 + finish.fight.kit.passives.finish.damagePct), way);
    assert.equal(damage(way, ['iron_arm'], third).amount, ender, `${way}: Iron Arm is over by then`);
  }
  // A Recall, and what follows it.
  const recalled = (entries) => {
    const enemy = tank(0, 5);
    const fight = start('Thrower', entries, [enemy]);
    swing(fight, enemy);
    fight.pass(0.5);
    const first = blows(fight, enemy).length;
    press(fight, enemy, 'recall');
    fight.pass(0.5);
    return blows(fight, enemy)[first];
  };
  const plain = recalled(['fed']);
  assert.equal(recalled(['iron_arm']), plain);
  near(recalled(['heavy_cuts']), plain * 1.16);
});

test('Iron Arm reaches farther, and Deep Cuts leaves the third press bleeding', () => {
  const long = start('Earthshaker', three('iron_arm', 'long_arm'), []);
  const [bash, , jump] = long.kit.chain;
  assert.equal(long.combat.reachFor('attack'), bash.range + long.kit.passives.opening.meleeReach);
  long.state.combat.step = 2;
  assert.equal(long.combat.reachFor('attack'), jump.range);

  for (const way of ['Blood', 'Earthshaker']) {
    const enemy = tank(0, 2);
    const fight = start(way, three('heavy_cuts', 'deep_cuts'), [enemy]);
    swing(fight, enemy);
    assert.ok(!(enemy.bleedTimer > 0), way);
    press(fight, enemy, way === 'Blood' ? 'bloodfeast' : 'jump');
    assert.ok(enemy.bleedTimer > 0, way);
  }
});

test('Heavy Finish: the free cuts of Go Mad get it on every way', () => {
  // Earthshaker leads, and Go Mad comes after enough in Blood.
  const learned = ['fed', 'thick_blood', 'heavy_cuts', 'fed', 'go_mad'];
  const ready = normalizeLearned(hero, ['skull_bash', 'skull_bash', 'skull_bash.skull_breaker', 'rock_hard', 'rock_hard', ...learned]);
  assert.ok(ready.includes('go_mad'));
  const without = normalizeLearned(hero, ready.filter((entry) => entry !== 'heavy_cuts').concat('thick_blood'));
  assert.ok(without.includes('go_mad'));
  const amount = (list) => {
    const enemy = tank(0, 2);
    const fight = arena({ heroId: 'berserker', learned: list }, [enemy]);
    assert.equal(fight.kit.style.name, 'Earthshaker');
    assert.equal(fight.use('skill1', enemy), 'used');
    fight.pass(0.3);
    return blows(fight, enemy)[0];
  };
  near(amount(ready), amount(without) * 1.16);
});

test('Skull Bash elsewhere: every second Bloodfeast or Recall cracks skulls, once for each', () => {
  const enemy = tank(0, 2);
  const fight = start('Blood', ['skull_bash'], [enemy]);
  const { times, stun } = fight.kit.passives.secondSkull;
  press(fight, enemy, 'bloodfeast');
  assert.equal(enemy.stunTimer, 0);
  press(fight, enemy, 'bloodfeast');
  near(blows(fight, enemy)[1], blows(fight, enemy)[0] * times);
  assert.equal(enemy.stunTimer, stun.seconds);

  const target = tank(0, 5);
  const thrower = start('Thrower', ['skull_bash'], [target]);
  const recall = () => {
    for (let index = 0; index < 2; index += 1) { swing(thrower, target); thrower.pass(0.5); thrower.state.combat.step = 0; }
    const before = blows(thrower, target).length;
    press(thrower, target, 'recall');
    thrower.pass(0.3);
    return blows(thrower, target).slice(before);
  };
  const [first] = recall();
  assert.equal(target.stunTimer, 0);
  const [second] = recall();
  near(second, first * times);
  assert.equal(thrower.events.filter(({ type, status }) => type === 'enemy-status' && status === 'stunned').length, 1, 'once, though two axes hit');
  // Nothing on the floor does not count.
  press(thrower, target, 'recall');
  assert.equal(thrower.state.combat.thirds, 2);
});

test('Rock Hard elsewhere: stone for a second, and its edges cut', () => {
  const taken = (entries, wait) => {
    const enemy = tank(0, 2);
    const fight = start('Blood', entries, [enemy]);
    press(fight, enemy, 'bloodfeast');
    fight.pass(wait);
    const before = fight.state.playerHp;
    const struck = lost(enemy);
    fight.combat.hurt('hero', 50, { attacker: enemy });
    return { amount: before - fight.state.playerHp, back: lost(enemy) - struck, fight };
  };
  const plain = taken(['fed'], 0).amount;
  const stone = taken(['rock_hard'], 0);
  near(stone.amount, plain * (1 - stone.fight.kit.passives.stoneSkin.armorPct));
  assert.equal(stone.back, 0);
  const late = taken(['rock_hard'], 1.1);
  assert.equal(late.amount, plain);
  assert.deepEqual([late.fight.count('stone-skin'), late.fight.count('stone-crumbled')], [1, 1]);
  const sharp = taken(three('rock_hard', 'sharp_edges'), 0);
  near(sharp.back, sharp.fight.kit.passives.stoneSkin.thorns.damage);
});

test('Head Start elsewhere: the first press of a fight is a leap, and the chain waits', () => {
  for (const way of ['Blood', 'Thrower']) {
    const [one, beside, far] = [tank(0, 6), tank(1, 7), tank(0, 12)];
    const fight = start(way, ['head_start'], [one, beside, far]);
    const { leap } = fight.kit.loaned;
    assert.equal(fight.combat.abilityFor('attack').id, 'leap');
    assert.equal(fight.combat.reachFor('attack'), leap.range);
    // The arena does not carry anybody, so the hero is there already.
    Object.assign(fight.hero, { x: 0, z: 4.5 });
    swing(fight, one);
    assert.deepEqual([lost(one) > 0, lost(beside) > 0, lost(far)], [true, true, 0]);
    near(lost(one), leap.damage);
    assert.equal(one.stunTimer, leap.stun.seconds);
    assert.equal(fight.state.combat.step, 0, 'no step used up');
    assert.equal(fight.combat.abilityFor('attack').id, fight.kit.chain[0].id);
    fight.pass(13);
    assert.equal(fight.combat.abilityFor('attack').id, fight.kit.chain[0].id, 'only once');
    fight.combat.roomCleared(one);
    assert.equal(fight.combat.abilityFor('attack').id, 'leap');
  }
  const again = start('Blood', three('head_start', 'leftovers'), [tank(0, 2)]);
  swing(again, tank(0, 2));
  again.pass(again.kit.loaned.leap.readyAgain + 0.1);
  assert.equal(again.combat.abilityFor('attack').id, 'leap');
  assert.equal(start('Earthshaker', ['head_start'], []).kit.loaned.leap, undefined);
});

test('Head Start elsewhere: a leap that is ready again does not change the move that is under way', () => {
  const target = tank(0, 7);
  const fight = start('Thrower', three('head_start', 'leftovers'), [target]);
  swing(fight, target);
  const { readyAgain } = fight.kit.loaned.leap;
  fight.pass(readyAgain - 0.1);
  fight.state.actionCooldowns.attack = 0;
  const { id } = fight.combat.abilityFor('attack');
  fight.combat.begin('attack');
  fight.pass(0.2);
  assert.equal(fight.combat.abilityFor('attack').id, 'leap');
  assert.equal(fight.combat.abilityUnderWay('attack').id, id);
  assert.ok(!fight.combat.abilityUnderWay('attack').rush);
});

test('Skull Splitter elsewhere: nobody who sleeps is woken by the axe', () => {
  for (const [way, id] of [['Blood', 'bloodfeast'], ['Earthshaker', 'jump']]) {
    const [close, asleep] = [tank(0, 2), tank(0, -8, { awake: false })];
    const fight = start(way, ['skull_splitter'], [close, asleep]);
    press(fight, close, id);
    fight.pass(0.5);
    assert.deepEqual([asleep.awake, lost(asleep)], [false, 0], way);
  }
});

test('Skull Splitter elsewhere: an axe for the farthest, which does not stay', () => {
  for (const [way, id] of [['Blood', 'bloodfeast'], ['Earthshaker', 'jump']]) {
    const [close, far, beyond] = [tank(0, 2, { awake: true }), tank(0, -8, { awake: true }), tank(0, -14, { awake: true })];
    const fight = start(way, ['skull_splitter'], [close, far, beyond]);
    press(fight, close, id);
    fight.pass(0.5);
    near(lost(far), fight.kit.passives.hurl.damage, way);
    assert.ok(far.z < -8, 'it flies');
    assert.equal(lost(beyond), 0);
    assert.deepEqual([fight.state.combat.axes.length, fight.count('axe-landed'), fight.count('axe-gone')], [0, 0, 1]);

    const [beside, boss] = [tank(0, 2, { awake: true }), tank(0, -8, { awake: true, boss: true })];
    const against = start(way, ['skull_splitter'], [beside, boss]);
    press(against, beside, id);
    against.pass(0.5);
    near(lost(boss), against.kit.passives.hurl.wardenDamage, way);
    assert.equal(boss.z, -8, 'bosses do not fly');
  }
  const pair = [tank(0, 2, { awake: true }), tank(0, -7, { awake: true }), tank(0, -8, { awake: true })];
  const two = start('Blood', three('skull_splitter', 'every_other'), pair);
  press(two, pair[0], 'bloodfeast');
  two.pass(0.5);
  assert.deepEqual(pair.slice(1).map((enemy) => lost(enemy) > 0), [true, true]);
});

test('Strong Catch elsewhere: one blow caught now and then, and an axe back', () => {
  const enemy = tank(0, 5);
  const fight = start('Earthshaker', ['strong_catch'], [enemy]);
  const { every, damage } = fight.kit.passives.catching;
  const full = fight.state.playerHp;
  fight.combat.hurt('hero', 20, {});
  assert.ok(fight.state.playerHp < full, 'nobody to throw it back at');
  fight.state.playerHp = full;
  fight.combat.hurt('hero', 20, { attacker: enemy });
  assert.equal(fight.state.playerHp, full);
  fight.pass(0.6);
  near(lost(enemy), damage);
  fight.combat.hurt('hero', 20, { attacker: enemy });
  assert.ok(fight.state.playerHp < full, 'not twice');
  fight.pass(every);
  assert.equal(fight.state.combat.catchWait, 0);

  const warm = start('Blood', three('strong_catch', 'warm_handle'), [enemy], { playerHp: 50 });
  warm.combat.hurt('hero', 20, { attacker: enemy });
  near(warm.state.playerHp, 50 + warm.state.playerMaxHp * warm.kit.passives.catching.healPct);
});

test('what only happens on another way can be drawn', () => {
  const drawn = [];
  const any = new Proxy({}, { get: (_, name) => () => drawn.push(name) });
  const body = { height: 1.8, root: { position: { x: 0, y: 0, z: 0 } }, face() {} };
  const drawing = createCombatShow({
    show: any, arms: any, light: any, magic: any, dome: any, hunt: any, sea: any, text() {}, playSfx() {}, shake() {}, spin() {}, hero: () => body, grown: () => [], spotOf: () => body.root.position,
  });
  drawing['leap-landed']({ x: 0, z: 0, radius: 3 });
  drawing['stone-skin']({ seconds: 1 });
  drawing['stone-crumbled']({});
  drawing['blow-caught']({});
  assert.deepEqual(drawn, ['jumpLanded', 'stoneOn', 'stoneOff', 'axesCaught']);
});
