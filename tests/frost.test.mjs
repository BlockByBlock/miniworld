// What a Mage of Frost does: how cold fills the bar of every enemy, what happens when it is
// full, and each of the nine skills at its first level and as either of its two versions.
// The numbers come from data/heroes, so tuning one never needs a change here.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { normalizeLearned } from '../src/game/skill-tree.js';
import { coldShare } from '../src/game/style-frost.js';
import {
  arena, foe, heroes, lost, upTo,
} from './support/arena.mjs';

const tank = (x, z, fields) => foe(x, z, { hp: 1e6, maxHp: 1e6, ...fields });
const mage = (...learned) => {
  assert.deepEqual(normalizeLearned(heroes.roster.mage, learned), learned, 'nothing that cannot be learned');
  return { heroId: 'mage', learned };
};
const three = (id, version) => [id, id, `${id}.${version}`];
const about = (value, wanted, message) => assert.ok(Math.abs(value / wanted - 1) < 0.06, `${message ?? 'got'} ${value} instead of ${wanted}`);
const near = (value, wanted, message) => assert.ok(Math.abs(value - wanted) < 1e-6, `${message ?? 'got'} ${value} instead of ${wanted}`);
const moveOf = (fight, wanted) => fight.kit.chain.find(({ id }) => id === wanted);
const barOf = (fight) => fight.kit.style.coldBar;
const isIced = ({ frozenTimer }) => frozenTimer > 0;

// Key 1 once, as the move with this name, and what it did to somebody.
function cast(fight, target, move = 'shard1') {
  const before = lost(target);
  fight.state.actionCooldowns.attack = 0;
  fight.state.combat.step = fight.kit.chain.findIndex(({ id }) => id === move);
  fight.state.combat.chainTimer = 1;
  assert.equal(fight.use('attack', target), 'used');
  return lost(target) - before;
}
// As many shards as it takes. Returns how many that were.
function freeze(fight, target) {
  for (let count = 1; count < 60; count += 1) {
    cast(fight, target);
    if (isIced(target)) return count;
  }
  throw new Error('never froze');
}
// A Mage who knows this skill, and nothing of what had to be learned before it.
function alone(entry, enemies, passive = null) {
  const fight = arena(upTo('mage', entry), enemies);
  for (const key of ['iceRing', 'iceArmor', 'frostbite', 'flashFreeze', 'snowQueen']) if (key !== passive) delete fight.kit.passives[key];
  return fight;
}
const thaw = (fight, target) => { while (isIced(target)) fight.pass(0.1); };
function hurtBy(fight, attacker, amount = 60) {
  fight.state.playerHp = fight.state.playerMaxHp;
  fight.combat.hurt('hero', amount, { attacker });
  return fight.state.playerMaxHp - fight.state.playerHp;
}

test('Frost: cold fills a bar, and whoever is full of it freezes solid', () => {
  const sizes = { foe: {}, champion: { boss: true, champion: true }, boss: { boss: true } };
  for (const [size, fields] of Object.entries(sizes)) {
    const target = tank(0, 5, fields);
    const fight = arena(mage('frostbite'), [target]);
    fight.kit.passives.frostbite.stays = 0;
    const { needs, more, freeze: ice } = barOf(fight);
    cast(fight, target);
    near(target.cold, 1 / needs[size], `${size} after one shard`);
    target.cold = 0;
    assert.equal(freeze(fight, target), needs[size], size);
    about(target.frozenTimer, ice.seconds, `${size}, and bosses for as long as anyone`);
    assert.equal(coldShare(target), 1);
    fight.pass(ice.seconds / 2);
    about(coldShare(target), 0.5, 'the bar shows how much of the ice is left');
    thaw(fight, target);
    assert.equal(target.cold, 0);
    assert.equal(freeze(fight, target), needs[size] + (more[size] ?? 0), `${size}, the second time`);
  }
});

test('Frost: the fuller the bar, the slower and weaker they are, until it melts', () => {
  const target = tank(0, 5);
  const fight = arena(mage('frostbite'), [target]);
  const { most, holds, melts } = barOf(fight);
  const whole = hurtBy(fight, target);
  assert.equal(fight.combat.paceOf(target), 1);
  cast(fight, target);
  const { cold } = target;
  near(fight.combat.paceOf(target), 1 - most * cold);
  about(hurtBy(fight, target), whole * (1 - most * cold));
  fight.pass(holds - 0.1);
  assert.equal(target.cold, cold, 'it holds');
  fight.pass(0.1 + cold / melts + 0.1);
  assert.deepEqual([target.cold, fight.combat.paceOf(target)], [0, 1]);
});

test('Frost: the spear hits ice much harder, and the ice stays', () => {
  for (const fields of [{}, { boss: true }]) {
    const target = tank(0, 5, fields);
    const beside = tank(1, 5);
    const fight = arena(mage('frostbite'), [target, beside]);
    const spear = moveOf(fight, 'spear');
    const damage = fields.boss ? spear.wardenDamage : spear.damage;
    about(cast(fight, target, 'spear'), damage, 'warm');
    freeze(fight, target);
    const { frozenTimer } = target;
    about(cast(fight, target, 'spear'), damage * spear.vsIce * (1 + barOf(fight).morePct), 'frozen');
    assert.deepEqual([target.frozenTimer, lost(beside)], [frozenTimer, 0]);
  }
});

test('Frost: ice from anywhere else is the same ice, and leaves the bar alone', () => {
  const target = tank(0, 5);
  const fight = arena(mage('frostbite'), [target]);
  cast(fight, target);
  const { cold } = target;
  assert.equal(fight.use('interrupt', target), 'used');
  assert.ok(isIced(target) && target.freezes === 0);
  cast(fight, target);
  assert.equal(target.cold, cold, 'somebody frozen gets no colder');
  thaw(fight, target);
  fight.pass(barOf(fight).holds - 0.2);
  assert.equal(target.cold, cold, 'nor warmer');
});

test('Ring of Ice rises around the hero and is cold', () => {
  const [close, far] = [tank(0, 2, { awake: true }), tank(0, 9, { awake: true })];
  const fight = arena(mage('ring_of_ice'), [close, far]);
  const { iceRing } = fight.kit.passives;
  const { needs } = barOf(fight);
  fight.pass(0.2);
  near(close.cold, iceRing.cold / needs.foe);
  assert.deepEqual([lost(close) > 0, lost(far), far.cold, fight.count('ice-ring')], [true, 0, 0, 1]);
  fight.pass(iceRing.wait - 0.5);
  assert.equal(fight.count('ice-ring'), 1);
  fight.pass(0.6);
  assert.equal(fight.count('ice-ring'), 2);
  // Everybody who freezes brings the next one closer.
  const before = fight.state.combat.ringWait;
  fight.pass(0.1);
  freeze(fight, close);
  assert.ok(fight.state.combat.ringWait <= before - iceRing.sooner && fight.state.combat.ringWait > 0);
  const [again, garden] = ['never_alone', 'garden_of_ice'].map((version) => arena(mage(...three('ring_of_ice', version)), []).kit.passives.iceRing);
  assert.ok(again.wait < garden.wait && garden.radius > again.radius && garden.cold > again.cold);
});

test('Ice Armor makes whoever hits the hero cold', () => {
  const [attacker, beside] = [tank(0, 5), tank(2, 5)];
  const armor = arena(mage('ice_armor'), [attacker, beside]);
  const thin = hurtBy(armor, attacker);
  near(attacker.cold, armor.kit.passives.iceArmor.cold / barOf(armor).needs.foe);
  assert.equal(beside.cold, 0);
  const shock = arena(mage(...three('ice_armor', 'cold_shock')), [attacker, beside]);
  hurtBy(shock, attacker);
  assert.ok(beside.cold > 0 || isIced(beside));
  const thick = arena(mage(...three('ice_armor', 'thick_ice')), []);
  about(hurtBy(thick, null), thin * (1 - thick.kit.passives.iceArmor.pct));
});

test('Frostbite: whoever was frozen once never gets warm again', () => {
  const [target, other] = [tank(0, 5, { awake: true }), tank(0, 30, { awake: true })];
  const fight = arena(mage(...three('frostbite', 'biting_cold')), [target, other]);
  const { stays, bite } = fight.kit.passives.frostbite;
  freeze(fight, target);
  thaw(fight, target);
  const before = lost(target);
  fight.pass(8);
  assert.equal(target.cold, stays);
  about(lost(target) - before, bite.damage * 8);
  assert.equal(lost(other), 0);
  assert.ok(freeze(fight, target) < barOf(fight).needs.foe, 'and freezes sooner');
});

test('Flash Freeze: now and then cold freezes somebody at once, and a boss more often', () => {
  const rate = (fields, entry = 'flash_freeze') => {
    const target = tank(0, 5, fields);
    const fight = alone(entry, [target], 'flashFreeze');
    for (let count = 0; count < 300; count += 1) {
      Object.assign(target, { cold: 0, frozenTimer: 0 });
      cast(fight, target);
    }
    assert.equal(target.freezes, 0, 'so the next ones need no more cold than before');
    return { share: fight.count('flash-freeze') / 300, ...fight.kit.passives.flashFreeze };
  };
  const [one, boss] = [rate({}), rate({ boss: true })];
  assert.ok(Math.abs(one.share - one.chance) < 0.02 && Math.abs(boss.share - boss.big) < 0.02, `${one.share} and ${boss.share}`);
  assert.ok(boss.big > one.chance);

  // Until it happens, and then how long it holds and who else is cold.
  const until = (entry) => {
    const crowd = [tank(0, 5, { boss: true }), tank(3, 5), tank(9, 5)];
    const fight = alone(entry, crowd, 'flashFreeze');
    for (let count = 0; fight.count('flash-freeze') === 0; count += 1) {
      assert.ok(count < 60);
      for (const enemy of crowd) enemy.cold = 0;
      cast(fight, crowd[0]);
    }
    const result = { held: crowd[0].frozenTimer, colds: crowd.slice(1).map(({ cold }) => cold), ...fight.kit.passives.flashFreeze };
    crowd[0].frozenTimer = 1e3;
    for (let count = 0; count < 20; count += 1) cast(fight, crowd[0]);
    assert.equal(fight.count('flash-freeze'), 1, 'nobody freezes who is frozen');
    return result;
  };
  const [deep, snap] = [until('flash_freeze.deep_freeze'), until('flash_freeze.cold_snap')];
  assert.ok(deep.held > snap.held + 0.5, `${deep.held} against ${snap.held}`);
  assert.deepEqual([deep.colds, snap.colds], [[0, 0], [snap.share, 0]]);
});

test('Blizzard: nobody walks through it, and it gets colder and colder', () => {
  const [close, far, boss] = [tank(0, 1.5), tank(0, 12), tank(1, 0, { boss: true })];
  const fight = alone('blizzard', [close, far, boss]);
  const { radius, seconds, cold, every } = fight.kit.abilities.skill2;
  assert.equal(fight.use('skill2'), 'used');
  fight.pass(every * 2.5);
  assert.ok(close.z > radius - 1 && close.z < radius, 'pushed to its edge');
  assert.ok(close.cold >= (2 * cold) / barOf(fight).needs.foe - 1e-6 && lost(close) > 0);
  assert.deepEqual([lost(far), boss.x], [0, 1]);
  Object.assign(fight.hero, { x: 0, z: 9 });
  fight.pass(0.6);
  assert.ok(lost(far) > 0, 'it goes where the hero goes');
  fight.pass(seconds);
  assert.equal(fight.count('zone-over'), 1);
});

test('Brittle: every hit on the ice makes the next one hurt more, until it melts', () => {
  const target = tank(0, 5);
  const fight = arena(upTo('mage', 'brittle'), [target]);
  const { pct, most } = fight.kit.style.brittle;
  freeze(fight, target);
  assert.equal(target.brittle, 0, 'the shard that froze it');
  const first = cast(fight, target);
  const second = cast(fight, target);
  about(second / first, 1 + pct / (1 + barOf(fight).morePct));
  for (let index = 0; index < most + 3; index += 1) cast(fight, target);
  assert.equal(target.brittle, most);
  thaw(fight, target);
  fight.pass(0.1);
  assert.equal(target.brittle, 0);

  const pair = [tank(0, 5), tank(3, 5)];
  const splinters = alone('brittle.splinters', pair);
  freeze(splinters, pair[0]);
  cast(splinters, pair[0]);
  splinters.pass(0.2);
  about(lost(pair[1]), splinters.kit.style.brittle.splinter.damage);
  assert.ok(pair[1].cold > 0);
  assert.equal(splinters.count('splinter'), 1, 'and none from a splinter');
});

test('Clean Break ends whoever is frozen and weak, and hits big ones harder', () => {
  const { below } = arena(upTo('mage', 'clean_break'), []).kit.style.cleanBreak;
  const [weak, strong] = [below - 0.05, below + 0.05].map((share) => {
    const target = foe(0, 5, { hp: 1e6 * share, maxHp: 1e6 });
    const fight = arena(upTo('mage', 'clean_break'), [target, tank(0, 50)]);
    freeze(fight, target);
    cast(fight, target, 'spear');
    return target;
  });
  assert.deepEqual([weak.dead, strong.dead], [true, false]);
  const boss = tank(0, 5, { boss: true });
  const fight = arena(upTo('mage', 'clean_break'), [boss]);
  freeze(fight, boss);
  const spear = moveOf(fight, 'spear');
  about(cast(fight, boss, 'spear'), spear.wardenDamage * spear.vsIce * (1 + barOf(fight).morePct) * fight.kit.style.cleanBreak.times);
});

test('Chain Frost jumps through a group, and hits somebody alone with all of it at once', () => {
  const group = [tank(0, 5), tank(3, 5), tank(5, 7)];
  const far = tank(0, 40);
  const fight = alone('chain_frost', [...group, far]);
  const { jumps, every, damage, harderPct, cold } = fight.kit.abilities.skill4;
  assert.equal(fight.use('skill4', group[0]), 'used');
  near(group[0].cold, cold / barOf(fight).needs.foe);
  about(lost(group[0]), damage);
  fight.pass(every * 2.5);
  about(lost(group[1]), damage * (1 + harderPct), 'harder with every jump');
  assert.ok(lost(group[2]) > lost(group[1]), 'somebody new before somebody it has met');
  fight.pass(every * jumps);
  assert.deepEqual([fight.count('ball-lands'), lost(far)], [jumps + 1, 0]);

  const boss = tank(0, 5, { boss: true });
  const duel = alone('chain_frost', [boss]);
  const { alone: single } = duel.kit.abilities.skill4;
  assert.equal(duel.use('skill4', boss), 'used');
  duel.pass(3);
  about(lost(boss), single.wardenDamage);
  assert.ok(single.wardenDamage > duel.kit.abilities.skill4.wardenDamage * 2);
  near(boss.cold, single.cold / barOf(duel).needs.boss);
  assert.deepEqual([duel.count('ball-bursts'), duel.count('ball-lands')], [1, 0]);

  // It ends with whoever was left.
  const last = [foe(0, 5, { hp: 1e6 }), foe(3, 5, { hp: 1 })];
  const short = arena(upTo('mage', 'chain_frost'), last);
  short.use('skill4', last[0]);
  short.pass(3);
  assert.deepEqual([last[1].dead, short.count('ball-lands')], [true, 3], 'back once, and nobody is near any more');
});

test('Snow Queen: a dome closes more often the less health is left, softens, and gives some back', () => {
  const attacker = tank(0, 30);
  // How many of a hundred blows close it, with this much health.
  const closings = (share, version) => {
    const fight = arena(upTo('mage', version ?? 'snow_queen'), [attacker]);
    for (let index = 0; index < 100; index += 1) {
      Object.assign(fight.state.combat, { dome: 0, domeWait: 0 });
      fight.state.playerHp = Math.round(fight.state.playerMaxHp * share);
      fight.combat.hurt('hero', 1, { attacker });
    }
    return fight.count('dome-closes');
  };
  const { chance, most } = arena(upTo('mage', 'snow_queen'), []).kit.passives.snowQueen;
  about(closings(1), chance * 100);
  assert.ok(Math.abs(closings(0.02) - most * 100) <= 4);

  const fight = alone('snow_queen', [attacker], 'snowQueen');
  const { seconds, wait, armorPct, healPct } = fight.kit.passives.snowQueen;
  const plain = hurtBy(fight, null);
  assert.equal(fight.count('dome-closes'), 0, 'only an enemy can');
  let softened = hurtBy(fight, attacker);
  while (fight.count('dome-closes') === 0) softened = hurtBy(fight, attacker);
  about(softened, plain * (1 - armorPct), 'the blow that closes it, too');
  const more = plain * (1 - armorPct);
  fight.combat.hurt('hero', 60, { attacker });
  const { playerHp } = fight.state;
  fight.pass(seconds + 0.1);
  about(fight.state.playerHp - playerHp, 2 * (more / (1 - armorPct)) * armorPct * healPct, 'back when it melts');
  assert.equal(fight.count('dome-melts'), 1);
  for (let index = 0; index < 12; index += 1) hurtBy(fight, attacker);
  assert.equal(fight.count('dome-closes'), 1, 'not so soon');
  fight.pass(wait);
  for (let index = 0; index < 12; index += 1) hurtBy(fight, attacker);
  assert.equal(fight.count('dome-closes'), 2);
  assert.deepEqual([attacker.cold, lost(attacker)], [0, 0], 'it is only about the hero');

  const mercy = arena(upTo('mage', 'snow_queen.her_mercy'), [attacker]);
  const { saves } = mercy.kit.passives.snowQueen;
  while (mercy.count('dome-closes') === 0) {
    mercy.state.playerHp = Math.round(mercy.state.playerMaxHp * (saves.below - 0.1));
    mercy.combat.hurt('hero', 1, { attacker });
  }
  assert.ok(mercy.state.playerHp > mercy.state.playerMaxHp * (saves.below - 0.1 + saves.healPct) - 3);
  assert.ok(arena(upTo('mage', 'snow_queen.long_reign'), []).kit.passives.snowQueen.seconds > seconds);
});

test('Endless Winter makes the whole room cold', () => {
  const [target, boss] = [tank(0, 5, { awake: true }), tank(0, 20, { boss: true, awake: true })];
  const fight = arena({ heroId: 'mage', learned: ['frostbite'], ultimateId: 'endlessWinter' }, [target, boss]);
  fight.state.combat.charge = 1;
  assert.equal(fight.use('ultimate'), 'used');
  const { first, every } = fight.kit.abilities.ultimate;
  fight.pass(first + 0.1);
  assert.ok(target.cold > 0 && boss.cold > 0);
  fight.pass(every * 2);
  assert.ok(target.freezes > 0 && boss.cold > 0);
});

test('Frost: what other Mages learn of it is just as cold', () => {
  const target = tank(0, 2, { awake: true });
  const learned = ['triple_bolt', 'triple_bolt', 'ring_of_ice'];
  const fight = arena({ heroId: 'mage', learned }, [target]);
  assert.equal(fight.kit.style.name, 'Fire');
  fight.pass(0.2);
  assert.ok(fight.count('ice-ring') > 0);
  assert.ok(target.cold > 0 && fight.combat.paceOf(target) < 1);
});
