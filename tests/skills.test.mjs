// What each skill does, at its first level and as either of its two versions. The
// numbers come from world.json, so tuning one never needs a change here.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { isActive } from '../src/game/companions.js';
import { learnBlock, normalizeLearned } from '../src/game/skill-tree.js';
import { MOST_AXES, MOST_STONES } from '../src/game/style-berserker.js';
import { CHAIN_SECONDS } from '../src/game/styles.js';
import {
  arena, damageOf, foe, heroes, lost, upTo,
} from './support/arena.mjs';

const tank = (x, z, fields) => foe(x, z, { hp: 1e6, maxHp: 1e6, ...fields });
const near = (value, wanted, message) => assert.ok(Math.abs(value - wanted) <= 1, `${message ?? 'got'} ${value} instead of ${wanted}`);
// Uses key 1 again and again.
function swing(fight, target, times) {
  for (let index = 0; index < times; index += 1) {
    fight.state.actionCooldowns.attack = 0;
    assert.equal(fight.use('attack', target), 'used');
  }
}

// Learned in this order, and nothing that cannot be learned.
const knows = (heroId) => (...entries) => {
  assert.deepEqual(normalizeLearned(heroes.roster[heroId], entries), entries, 'nothing that cannot be learned');
  return { heroId, learned: entries };
};
// For numbers that are rounded more than once.
const about = (value, wanted, message) => assert.ok(Math.abs(value / wanted - 1) < 0.06, `${message ?? 'got'} ${value} instead of ${wanted}`);
const movesOf = (fight) => fight.events.filter(({ type }) => type === 'released').map(({ ability }) => ability.id);
const three = (id, version) => [id, id, `${id}.${version}`];
const moveOf = (fight, wanted) => fight.kit.chain.find(({ id }) => id === wanted);

// Every blow of one press, without what follows later.
function press(fight, target) {
  const before = lost(target);
  swing(fight, target, 1);
  return lost(target) - before;
}

// --- Mage --------------------------------------------------------------------

const mage = knows('mage');

test('Mage: three ways to cast, and the first skill decides', () => {
  const chain = (...entries) => arena(mage(...entries), []).kit.chain.map(({ name }) => name).join(', ');
  assert.equal(chain(), 'Spark, Spark, Blast');
  assert.equal(chain('triple_bolt'), 'Bolt, Bolt, Fireball');
  assert.equal(chain('ring_of_ice'), 'Shard, Shard, Ice Spear');
  assert.equal(chain('echo'), 'Pulse, Pulse, Rewind');
  assert.equal(arena(upTo('mage', 'meteor'), []).kit.chain.map(({ name }) => name).join(', '), 'Bolt, Bolt, Fireball, Meteor');
});

test('Mage, Fire: bolts set flames, and the fireball blows up every flame in the room', () => {
  const [one, other, clean] = [tank(0, 5), tank(7, 4), tank(-7, 4)];
  const fight = arena(mage('too_hot'), [one, other, clean]);
  const { flame } = fight.kit.style;
  swing(fight, one, 1);
  swing(fight, other, 1);
  assert.deepEqual([one.flames, other.flames, clean.flames], [1, 1, 0]);
  const before = lost(other);
  about(press(fight, one), moveOf(fight, 'fireball').damage + flame.damage);
  about(lost(other) - before, flame.damage, 'as far away as it is');
  assert.equal(lost(clean), 0);
  assert.deepEqual([one.flames, other.flames], [0, 0]);

  // Flames burn a little, and go out.
  swing(fight, one, 1);
  const struck = lost(one);
  fight.pass(flame.seconds + 0.1);
  near(lost(one) - struck, flame.burn.damage);
  assert.equal(one.flames, 0);

  // It goes off where the target stood, whoever is left.
  const falling = tank(0, 5);
  const flights = [];
  const late = arena(mage('too_hot'), [falling, clean], {}, { launch: (slot, ability, target, arrive) => flights.push(arrive) });
  late.state.combat.step = 2;
  swing(late, falling, 1);
  Object.assign(falling, { dead: true });
  Object.assign(clean, { x: 1, z: 5, flames: 2, flameTimer: 5 });
  flights.pop()();
  assert.ok(lost(clean) >= moveOf(late, 'fireball').damage + 2 * flame.damage - 1);
});

test('Mage, Fire: a bolt splits, or hits one enemy with all of it', () => {
  const crowd = [tank(0, 5), tank(2, 5), tank(-2, 5), tank(20, 5)];
  const fight = arena(mage('triple_bolt'), crowd);
  swing(fight, crowd[0], 1);
  assert.deepEqual(crowd.map(({ flames }) => flames), [1, 1, 1, 0]);
  const alone = tank(0, 5);
  const one = arena(mage('triple_bolt'), [alone]);
  about(press(one, alone), 3 * moveOf(one, 'bolt1').damage);
  assert.equal(alone.flames, 3);
  const five = arena(mage(...three('triple_bolt', 'five_bolts')), [alone]);
  five.use('attack', alone);
  assert.equal(alone.flames, 8);
});

test('Mage, Fire: whoever comes close is burnt and thrown back, but not all the time', () => {
  const [close, far, boss] = [tank(0, 2, { awake: true }), tank(0, 6, { awake: true }), tank(1, 0, { awake: true, boss: true })];
  const fight = arena(mage('too_hot'), [close, far, boss]);
  fight.pass(0.2);
  const { tooHot } = fight.kit.passives;
  assert.ok(close.z > tooHot.radius && close.flames === tooHot.flames);
  assert.deepEqual([lost(far), boss.x], [0, 1], 'a boss is too heavy');
  assert.ok(lost(boss) >= tooHot.wardenDamage);
  Object.assign(close, { x: 0, z: 2 });
  const struck = fight.count('too-hot');
  fight.pass(1);
  assert.equal(fight.count('too-hot'), struck);
  fight.pass(tooHot.wait);
  assert.ok(fight.count('too-hot') > struck);
});

test('Mage, Fire: a breath that covers everyone in flames, and the fireball right after it', () => {
  const [ahead, beside, behind] = [tank(0, 6), tank(2, 6), tank(0, -4)];
  const fight = arena(mage('triple_bolt', 'dragon_breath'), [ahead, beside, behind]);
  assert.equal(fight.use('skill1', ahead), 'used');
  fight.pass(1);
  assert.equal(fight.use('attack', ahead), 'under-way', 'no breath left for anything else');
  const { seconds, every, damage } = fight.kit.abilities.skill1;
  fight.pass(seconds);
  assert.ok(lost(ahead) >= (seconds / every) * Math.floor(damage), `${lost(ahead)}`);
  assert.ok(ahead.flames >= 4 && beside.flames >= 4);
  assert.equal(lost(behind), 0);
  assert.equal(fight.combat.abilityFor('attack').id, 'fireball');

  const round = arena(mage(...three('dragon_breath', 'three_heads')), [ahead, behind]);
  round.use('skill1', ahead);
  round.pass(1);
  assert.ok(lost(behind) > 0);
  // In another style it still burns, and key 1 goes on as before.
  const cold = arena(mage('ring_of_ice', 'ice_armor', 'dragon_breath'), [tank(0, 6)]);
  cold.use('skill1', cold.combat.pickTarget('skill1'));
  cold.pass(seconds + 0.1);
  assert.equal(cold.combat.abilityFor('attack').id, 'shard1');
});

test('Mage, Fire: flames that jump, a floor that burns, and warmth from every flame', () => {
  const crowd = [tank(0, 5), tank(3, 5), tank(6, 5), tank(30, 5)];
  const fight = arena(upTo('mage', 'wildfire'), crowd);
  swing(fight, crowd[0], 1);
  const { every } = fight.kit.style.wildfire;
  fight.pass(every * 2 + 0.2);
  assert.deepEqual(crowd.map(({ flames }) => flames > 0), [true, true, true, false], 'from one to the next');
  const alone = tank(0, 5);
  const grows = arena(upTo('mage', 'wildfire'), [alone]);
  swing(grows, alone, 1);
  grows.pass(every * 2 + 0.2);
  assert.ok(alone.flames > 1, 'with nobody near, the fire grows');

  const target = tank(0, 5);
  const ground = arena(upTo('mage', 'burning_ground'), [target]);
  ground.state.combat.step = 2;
  swing(ground, target, 1);
  const struck = lost(target);
  const { scorch } = moveOf(ground, 'fireball');
  ground.pass(scorch.seconds + 0.1);
  assert.ok(lost(target) - struck >= scorch.seconds * scorch.damage);
  assert.equal(target.flames, Math.floor(scorch.seconds));

  const burning = tank(0, 5, { flames: 5, flameTimer: 5 });
  const warm = arena(upTo('mage', 'warm_heart'), [burning], { playerHp: 10 });
  warm.state.combat.step = 2;
  swing(warm, burning, 1);
  near(warm.state.playerHp - 10, 5 * warm.kit.style.flame.healPct * warm.kit.maxHp);
});

test('Mage, Fire: a spirit that throws along, too many flames, and a meteor', () => {
  const target = tank(0, 5);
  const fight = arena(upTo('mage', 'fire_spirit.spirit_twins'), [target]);
  const { spirit } = fight.kit.passives;
  swing(fight, target, 1);
  const before = lost(target);
  fight.pass(0.5);
  assert.equal(fight.count('spirit-throws'), 2);
  assert.ok(lost(target) - before >= 2 * Math.round(spirit.damage));

  const [hot, beside, away] = [tank(0, 5), tank(2, 5), tank(20, 5)];
  const white = arena(upTo('mage', 'white_hot'), [hot, beside, away]);
  const { whiteHot, flame } = white.kit.style;
  Object.assign(hot, { flames: whiteHot.at - 1, flameTimer: 5 });
  swing(white, hot, 1);
  const struck = lost(hot);
  white.pass(0.35);
  const [{ count }] = white.events.filter(({ type }) => type === 'white-hot');
  assert.ok(count >= whiteHot.at && lost(hot) - struck >= count * flame.damage * whiteHot.times - 1);
  assert.deepEqual([hot.flames, lost(beside) > 0, lost(away)], [0, true, 0]);

  const crowd = [tank(0, 5), tank(8, 5), tank(9, 5), tank(8, 6)];
  const sky = arena(upTo('mage', 'meteor'), crowd);
  sky.state.combat.step = 3;
  swing(sky, crowd[0], 1);
  sky.pass(1);
  assert.deepEqual(crowd.map((enemy) => lost(enemy) > 0), [false, true, true, true], 'on the biggest crowd');
  assert.ok(crowd[1].flames >= moveOf(sky, 'meteor').flames);
});

test('Mage, Frost: two shards freeze, and the spear shatters whoever is frozen', () => {
  const [target, beside, far] = [tank(0, 5), tank(2, 5), tank(9, 5)];
  const fight = arena(mage('ring_of_ice'), [target, beside, far]);
  const spear = moveOf(fight, 'spear');
  swing(fight, target, 1);
  assert.equal(target.frozenTimer, 0);
  swing(fight, target, 1);
  assert.equal(target.frozenTimer, fight.kit.style.frost.freeze.seconds);
  about(press(fight, target), spear.damage * spear.vsIce);
  assert.deepEqual([target.frozenTimer, lost(beside), lost(far)], [0, spear.pieces.damage, 0]);

  // A boss moves again at once, but the ice is still on it.
  const boss = tank(0, 5, { boss: true });
  const cold = arena(mage('ring_of_ice'), [boss]);
  swing(cold, boss, 2);
  cold.pass(0.6);
  assert.equal(boss.frozenTimer, 0);
  about(press(cold, boss), spear.wardenDamage * spear.vsIce);
  Object.assign(boss, { hp: boss.maxHp });
  cold.state.combat.step = 2;
  about(press(cold, boss), spear.wardenDamage, 'nothing to shatter');
});

test('Mage, Frost: a ring of ice around the hero, and ice for whoever hits them', () => {
  const [close, far] = [tank(0, 2, { awake: true }), tank(0, 9, { awake: true })];
  const fight = arena(mage('ring_of_ice'), [close, far]);
  const { iceRing } = fight.kit.passives;
  fight.pass(0.2);
  assert.ok(close.frozenTimer > 0 && lost(close) > 0 && lost(far) === 0);
  assert.equal(fight.count('ice-ring'), 1);
  fight.pass(iceRing.wait - 0.5);
  assert.equal(fight.count('ice-ring'), 1);
  fight.pass(0.6);
  assert.equal(fight.count('ice-ring'), 2);

  const [attacker, beside] = [tank(0, 5), tank(2, 5)];
  const armor = arena(mage('ice_armor'), [attacker, beside]);
  armor.combat.hurt('hero', 10, { attacker });
  assert.deepEqual([attacker.frozenTimer, beside.frozenTimer], [armor.kit.passives.iceArmor.freeze.seconds, 0]);
  const shock = arena(mage(...three('ice_armor', 'cold_shock')), [attacker, beside]);
  shock.combat.hurt('hero', 10, { attacker });
  assert.ok(beside.frozenTimer > 0);
  const [thin, thick] = [armor, arena(mage(...three('ice_armor', 'thick_ice')), [])].map((one) => {
    one.state.playerHp = one.state.playerMaxHp;
    one.combat.hurt('hero', 40, {});
    return one.state.playerMaxHp - one.state.playerHp;
  });
  assert.ok(thick < thin);
});

test('Mage, Frost: nobody walks through a blizzard', () => {
  const [close, far, boss] = [tank(0, 1.5), tank(0, 12), tank(1, 0, { boss: true })];
  const fight = arena(mage('blizzard'), [close, far, boss]);
  const { radius, seconds, chill } = fight.kit.abilities.skill2;
  assert.equal(fight.use('skill2'), 'used');
  fight.pass(chill.after + 0.1);
  assert.ok(close.z > radius - 1 && close.z < radius, 'pushed to its edge');
  assert.ok(close.frozenTimer > 0 && lost(close) > 0);
  assert.deepEqual([lost(far), boss.x], [0, 1]);
  Object.assign(fight.hero, { x: 0, z: 9 });
  fight.pass(0.6);
  assert.ok(lost(far) > 0, 'it goes where the hero goes');
  fight.pass(seconds);
  assert.equal(fight.count('zone-over'), 1);
});

test('Mage, Frost: cracks in the ice, and whoever thaws is weaker for good', () => {
  const target = tank(0, 5);
  const fight = arena(upTo('mage', 'cracks'), [target]);
  const { cracks } = fight.kit.style;
  swing(fight, target, 1);
  fight.pass(0.5);
  swing(fight, target, 1);
  assert.equal(target.cracks, 0, 'the shard that froze it');
  fight.pass(0.5);
  assert.equal(target.cracks, cracks.splinters);
  const spear = moveOf(fight, 'spear');
  about(press(fight, target), spear.damage * spear.vsIce * (1 + cracks.pct * cracks.splinters));
  assert.equal(target.cracks, 0);

  const attacker = tank(0, 2);
  const bitten = arena(mage(...three('ring_of_ice', 'never_alone'), 'ice_armor', 'frostbite'), [attacker]);
  const hurtBy = () => {
    bitten.state.playerHp = bitten.state.playerMaxHp;
    bitten.combat.hurt('hero', 60, { attacker });
    return bitten.state.playerMaxHp - bitten.state.playerHp;
  };
  const whole = hurtBy();
  bitten.pass(5);
  assert.equal(attacker.frozenTimer, 0);
  about(hurtBy(), whole * (1 - bitten.kit.passives.frostbite.pct));
});

test('Mage, Frost: colder and colder, a clean break, and a block of ice', () => {
  const [enemy, asleep] = [tank(0, 9, { awake: true }), tank(0, 9)];
  const cold = arena(upTo('mage', 'colder'), [enemy]);
  const { colder } = cold.kit.passives;
  assert.equal(cold.combat.paceOf(enemy), 1);
  cold.pass(colder.seconds / 2);
  about(cold.combat.paceOf(enemy), 1 - colder.pct / 2);
  assert.equal(cold.count('all-frozen'), 0);
  cold.pass(colder.seconds / 2 + 0.1);
  about(cold.combat.paceOf(enemy), 1 - colder.pct);
  assert.equal(cold.count('all-frozen'), 1);
  cold.combat.roomCleared();
  assert.equal(cold.combat.paceOf(enemy), 1, 'the next fight starts warm');
  const quiet = arena(upTo('mage', 'colder'), [asleep]);
  quiet.pass(colder.seconds);
  assert.equal(quiet.combat.paceOf(asleep), 1);

  const [weak, strong] = [0.4, 0.9].map((share) => {
    const target = foe(0, 5, { hp: 1e6 * share, maxHp: 1e6 });
    const fight = arena(upTo('mage', 'clean_break'), [target, tank(0, 50)]);
    swing(fight, target, 3);
    return target;
  });
  assert.deepEqual([weak.dead, strong.dead], [true, false]);

  const attacker = tank(0, 9);
  const block = arena(upTo('mage', 'block_of_ice'), [attacker]);
  block.combat.hurt('hero', 1e6, { attacker });
  const { seconds, healPct } = block.kit.passives.block;
  near(block.state.playerHp, 1 + block.kit.maxHp * healPct, 'saved from the last blow');
  assert.equal(block.count('hero-down'), 0);
  const hp = block.state.playerHp;
  block.combat.hurt('hero', 1e6, { attacker });
  assert.equal(block.state.playerHp, hp, 'nothing gets in');
  block.pass(seconds + 0.1);
  block.combat.hurt('hero', 1e6, { attacker });
  assert.equal(block.count('hero-down'), 1, 'only once in a fight');
});

test('Mage, Frost: a golem takes the blows meant for the hero, and freezes', () => {
  const target = tank(0, 3, { awake: true });
  const fight = arena(upTo('mage', 'ice_golem'), [target]);
  const [golem] = fight.state.companions;
  Object.assign(golem, { x: 0, z: 1.5 });
  assert.deepEqual(fight.combat.victimsFor(target), [golem]);
  for (let step = 0; step < 60 && lost(target) === 0; step += 1) fight.combat.updateCompanions(0.05, [target]);
  assert.ok(lost(target) > 0 && target.frozenTimer > 0);
  Object.assign(golem, { z: -20 });
  assert.deepEqual(fight.combat.victimsFor(target), ['hero', golem], 'out of hearing');
  fight.combat.hurt(golem, 1e6, { attacker: target });
  assert.deepEqual(fight.combat.victimsFor(target), ['hero']);
  fight.combat.roomCleared();
  assert.ok(isActive(golem));
  assert.equal(arena(upTo('mage', 'ice_golem.two_golems'), []).state.companions.length, 2);
});

test('Mage, Time: Rewind does it all again, but never what it did itself', () => {
  const [target, other] = [tank(0, 5), tank(30, 5)];
  const fight = arena(mage('echo'), [target, other]);
  fight.kit.passives.echo.every = 1000;
  const pulse = moveOf(fight, 'pulse1').damage;
  const { damage, seconds } = moveOf(fight, 'rewind');
  swing(fight, target, 2);
  about(press(fight, target), damage + 2 * pulse);
  assert.equal(lost(other), damage, 'everyone in the room');
  swing(fight, target, 2);
  about(press(fight, target), damage + 4 * pulse, 'the first two are not forgotten yet');
  fight.pass(seconds + 0.5);
  fight.state.combat.step = 2;
  about(press(fight, target), damage, 'but now they are');

  const long = arena(upTo('mage', 'long_memory'), [target]);
  swing(long, target, 2);
  long.pass(seconds + long.kit.passives.rewind.moreSeconds - 0.5);
  long.state.combat.step = 2;
  assert.ok(press(long, target) > 2 * pulse);
});

test('Mage, Time: spells that go off again, and health that comes back', () => {
  const target = tank(0, 5);
  const fight = arena(mage('echo'), [target]);
  const { every } = fight.kit.passives.echo;
  swing(fight, target, every);
  fight.pass(0.5);
  const [again] = fight.events.filter(({ type, echo }) => type === 'released' && echo);
  assert.equal(again.ability.id, 'pulse1', 'the same move, and the chain goes on');
  assert.equal(fight.combat.abilityFor('attack').id, 'pulse2');
  assert.equal(fight.events.filter(({ type, echo }) => type === 'released' && echo).length, 1, 'an echo has no echo');

  const fresh = tank(0, 5);
  const undo = arena(mage(...three('undo', 'give_it_back')), [fresh]);
  undo.combat.hurt('hero', 30, {});
  const wound = undo.state.playerMaxHp - undo.state.playerHp;
  undo.state.combat.step = 2;
  const hit = press(undo, fresh);
  assert.equal(undo.state.playerHp, undo.state.playerMaxHp);
  about(hit, moveOf(undo, 'rewind').damage + wound * undo.kit.passives.rewind.paybackPct);
  undo.state.combat.step = 2;
  about(press(undo, fresh), moveOf(undo, 'rewind').damage, 'only once');
});

test('Mage, Time: racing ahead, and all of it again at the end', () => {
  for (const [style, move] of [['undo', 'pulse1'], ['triple_bolt', 'bolt1']]) {
    const target = tank(0, 5);
    const fight = arena(mage(style, 'fast_forward'), [target]);
    const slow = fight.combat.cooldownFor('attack');
    fight.state.combat.step = 0;
    assert.equal(fight.use('skill3'), 'used');
    assert.ok(fight.combat.cooldownFor('attack') < slow / 2);
    swing(fight, target, 2);
    if (style === 'undo') assert.equal(fight.combat.abilityFor('attack').id, 'pulse1', 'Rewind waits for the end');
    assert.equal(movesOf(fight)[1], move);
    fight.pass(0.4);
    const before = lost(target);
    fight.pass(fight.kit.abilities.skill3.seconds);
    assert.equal(fight.count('rewind'), 1);
    assert.ok(lost(target) - before >= before, 'everything twice');
    fight.state.combat.step = 0;
    assert.equal(fight.combat.cooldownFor('attack'), slow);
  }
});

test('Mage, Time: a slow world, a moment that stands still, and time from the fallen', () => {
  const [close, far] = [tank(0, 4, { awake: true }), tank(0, 12, { awake: true })];
  const slow = arena(upTo('mage', 'slow_world'), [close, far]);
  assert.equal(slow.combat.paceOf(close), 1 - slow.kit.passives.slowWorld.pct);
  assert.equal(slow.combat.paceOf(far), 1);

  const still = arena(upTo('mage', 'stand_still'), [close, far]);
  still.state.combat.step = 2;
  swing(still, close, 1);
  assert.ok(close.stunTimer > 0 && far.stunTimer > 0);

  const [falling, standing] = [foe(0, 5, { hp: 1 }), tank(9, 9)];
  const borrow = arena(upTo('mage', 'borrowed_time'), [falling, standing]);
  borrow.state.actionCooldowns.signature = 9;
  swing(borrow, falling, 1);
  near(borrow.state.actionCooldowns.signature, 9 - borrow.kit.passives.borrowed.seconds);

  const thief = arena(upTo('mage', 'stolen_time'), [close, far]);
  const alone = thief.combat.cooldownFor('attack');
  thief.pass(0.2);
  about(thief.combat.cooldownFor('attack'), alone / (1 + thief.kit.passives.stolen.pct), 'one of them is near');
});

test('Mage, Time: somebody who would have died gets another try', () => {
  const attacker = tank(0, 9, { awake: true });
  const fight = arena(upTo('mage', 'try_again'), [attacker]);
  fight.pass(1);
  fight.combat.hurt('hero', 20, { attacker });
  fight.pass(1);
  fight.combat.hurt('hero', 1e6, { attacker });
  assert.equal(fight.count('hero-down'), 0);
  assert.equal(fight.state.playerHp, fight.state.playerMaxHp, 'as five seconds ago');
  fight.combat.hurt('hero', 1e6, { attacker });
  assert.equal(fight.count('hero-down'), 1);
  const more = arena(upTo('mage', 'try_again.and_again'), [attacker]);
  for (let blow = 0; blow < 4; blow += 1) more.combat.hurt('hero', 1e6, { attacker });
  assert.deepEqual([more.count('time-jumped'), more.count('hero-down')], [3, 1]);
});

// --- Knight ------------------------------------------------------------------

const knight = knows('knight');

test('Knight: three ways to fight, and the first skill decides', () => {
  const chain = (...entries) => arena(knight(...entries), []).kit.chain.map(({ name }) => name).join(', ');
  assert.equal(chain(), 'Cut, Cut, Wide Slash');
  assert.equal(chain('parry'), 'Stab, Slash, Perfect Blow');
  assert.equal(chain('big_shield'), 'Bash, Bash, Charge');
  assert.equal(chain('holy_wrath'), 'Swing, Swing, Pillar of Light');
});

test('Knight, Duelist: a perfect blow is worth several others, and three stabs come at once', () => {
  const [target, other] = [tank(0, 2), tank(1, 2)];
  const fight = arena(knight('parry'), [target, other]);
  assert.deepEqual([press(fight, target), press(fight, target), press(fight, target)], ['stab', 'slash', 'perfect'].map((id) => moveOf(fight, id).damage));
  assert.equal(lost(other), moveOf(fight, 'slash').damage, 'only the slash hits more than one');

  const boss = tank(0, 2, { boss: true });
  const slayer = arena(knight('parry'), [boss]);
  swing(slayer, boss, 2);
  assert.equal(press(slayer, boss), moveOf(slayer, 'perfect').damage, 'bosses have a weak spot, too');

  const row = [tank(0, 2), tank(1, 2)];
  const stabs = arena(knight(...three('three_stabs', 'three_slashes')), row);
  stabs.use('attack', row[0]);
  stabs.pass(0.4);
  assert.deepEqual(row.map(lost), [3 * moveOf(stabs, 'stab').damage, 0], 'a stab goes for one');
  swing(stabs, row[0], 1);
  stabs.pass(0.4);
  assert.equal(lost(row[1]), 3 * moveOf(stabs, 'slash').damage);
});

test('Knight, Duelist: some hits do nothing, and the answer is perfect', () => {
  const attacker = tank(0, 2);
  const guard = arena(knight('parry'), [attacker]);
  for (let blow = 0; blow < 20; blow += 1) {
    guard.state.playerHp = guard.state.playerMaxHp;
    guard.combat.hurt('hero', 10, { attacker });
  }
  assert.equal(guard.count('parried'), 5, 'one in four');
  assert.equal(guard.count('hero-hit'), 15);
  assert.equal(lost(attacker), 5 * guard.kit.passives.parry.damage);

  const stunned = arena(knight(...three('parry', 'not_even_close')), [attacker]);
  while (stunned.count('parried') === 0) stunned.combat.hurt('hero', 1, { attacker });
  assert.ok(attacker.stunTimer > 0);

  const target = tank(0, 2);
  const answer = arena(knight(...three('parry', 'every_other_hit'), ...three('riposte', 'second_breath')), [target]);
  assert.equal(answer.combat.abilityFor('attack').id, 'stab');
  answer.state.playerHp = 40;
  while (answer.count('parried') === 0) answer.combat.hurt('hero', 1, { attacker: null });
  assert.ok(answer.state.playerHp > 40, 'a deep breath');
  assert.equal(answer.combat.abilityFor('attack').id, 'perfect');
  about(press(answer, target), moveOf(answer, 'perfect').damage * (1 + answer.kit.passives.answer.harderPct));
  assert.equal(answer.combat.abilityFor('attack').id, 'stab', 'and the chain goes on where it was');

  // What the hero has set out on stays the same move, whatever happens on the way.
  answer.combat.begin('attack');
  answer.combat.hurt('hero', 1);
  answer.combat.hurt('hero', 1);
  answer.combat.release('attack', target);
  assert.deepEqual(movesOf(answer), ['perfect', 'stab']);
  assert.equal(answer.combat.abilityFor('attack').id, 'perfect');
});

test('Knight, Duelist: a duel gets worse with every blow, and may go on with the next one', () => {
  const [first, second] = [tank(0, 2), tank(0, 2.5)];
  const fight = arena(knight('parry', 'parry', 'three_stabs', ...three('duel', 'next_please').slice(0, 2)), [first, second]);
  const stab = moveOf(fight, 'slash').damage;
  swing(fight, first, 1);
  about(press(fight, first), stab * (1 + fight.kit.passives.duel.pct));
  swing(fight, first, 30);
  const { pct, max } = fight.kit.passives.duel;
  while (fight.combat.abilityFor('attack').id !== 'slash') swing(fight, first, 1);
  about(press(fight, first), stab * (1 + pct * max), 'at most');
  while (fight.combat.abilityFor('attack').id !== 'slash') swing(fight, first, 1);
  assert.equal(press(fight, second), stab, 'a new enemy is a new duel');

  const polite = arena(knight('parry', 'parry', 'three_stabs', ...three('duel', 'next_please')), [first, second]);
  swing(polite, first, 13);
  assert.equal(polite.combat.abilityFor('attack').id, 'slash');
  about(press(polite, second), stab * (1 + polite.kit.passives.duel.pct * Math.floor(12 * polite.kit.passives.duel.keeps)));
});

test('Knight, Duelist: a second perfect blow, one that ends it, and one more for the crowd', () => {
  const target = tank(0, 2);
  const twice = arena(upTo('knight', 'twice_perfect.three_times'), [target]);
  swing(twice, target, 6);
  assert.deepEqual(movesOf(twice), ['stab', 'slash', 'perfect', 'perfect2', 'perfect3', 'stab']);

  const { below, times } = arena(upTo('knight', 'finisher'), []).kit.passives.finisher;
  const last = (fields) => {
    const enemy = foe(0, 2, { maxHp: 1e6, ...fields });
    const fight = arena(upTo('knight', 'finisher'), [enemy]);
    fight.state.combat.step = 2;
    return { enemy, dealt: press(fight, enemy), full: moveOf(fight, 'perfect').damage };
  };
  assert.equal(last({ hp: 1e6 * below - 1 }).enemy.dead, true, 'an ordinary enemy is as good as dead');
  assert.equal(last({ hp: 1e6 * below + 1 }).enemy.dead, false);
  for (const who of ['tough', 'boss']) {
    const enemy = foe(0, 2, { hp: 1e5, maxHp: 1e6, [who]: true });
    const fight = arena(upTo('knight', 'finisher'), [enemy]);
    fight.state.combat.step = 2;
    swing(fight, enemy, 1);
    assert.equal(1e5 - enemy.hp, moveOf(fight, 'perfect').damage * times, who);
  }

  const crowd = [foe(0, 2, { hp: 1 }), foe(1, 2, { hp: 1 }), tank(0, 2.5)];
  const show = arena(upTo('knight', 'encore.standing_ovation'), crowd);
  show.state.combat.step = 2;
  swing(show, crowd[0], 1);
  swing(show, crowd[1], 1);
  assert.equal(show.count('encore'), 2);
  const { harderPct } = show.kit.passives.encore;
  about(press(show, crowd[2]), moveOf(show, 'perfect').damage * (1 + 2 * harderPct), 'each one harder than the last');
  assert.equal(show.combat.abilityFor('attack').id, 'stab', 'nobody fell, so the chain goes on');
});

test('Knight, Duelist: nothing hurts right after a perfect blow, and key 6 makes every blow perfect', () => {
  const target = tank(0, 2);
  const calm = arena(upTo('knight', 'perfect_defense.perfect_health'), [target], { playerHp: 50 });
  calm.state.combat.step = 2;
  swing(calm, target, 1);
  const hp = calm.state.playerHp;
  assert.ok(hp > 50);
  calm.combat.hurt('hero', 30, { attacker: target });
  assert.equal(calm.state.playerHp, hp);
  assert.equal(calm.count('shrugged-off'), 1);
  calm.pass(calm.kit.passives.perfectDefense.seconds + 0.05);
  calm.combat.hurt('hero', 30, { attacker: null });
  assert.ok(calm.state.playerHp < hp);

  // It works in any style, and the chain waits meanwhile.
  for (const [style, next] of [['three_stabs', 'slash'], ['walking_fortress', 'bash2'], ['holy_wrath', 'swing2']]) {
    const moment = arena(knight(style, 'perfect_moment'), [target]);
    swing(moment, target, 1);
    assert.equal(moment.use('skill1'), 'used');
    swing(moment, target, 3);
    assert.deepEqual(movesOf(moment).slice(-3), ['perfect', 'perfect', 'perfect']);
    moment.pass(moment.kit.abilities.skill1.seconds);
    assert.equal(moment.combat.abilityFor('attack').id, next);
  }
  const better = arena(knight(...three('perfect_moment', 'more_than_perfect')), [target]);
  better.use('skill1');
  about(press(better, target), better.kit.loaned.perfect.damage * (1 + better.kit.abilities.skill1.harderPct));
});

test('Knight, Juggernaut: a bash stuns, and a charge runs down whoever was stunned', () => {
  const [target, behind, aside] = [tank(0, 2), tank(0, 3.5), tank(5, 2)];
  const fight = arena(knight('walking_fortress'), [target, behind, aside]);
  swing(fight, target, 2);
  assert.ok(target.stunTimer > 0);
  const { damage, vsDazed } = moveOf(fight, 'charge');
  assert.equal(press(fight, target), damage * vsDazed);
  assert.deepEqual([lost(behind), lost(aside)], [damage, 0], 'everyone in the way');
  assert.ok(fight.hero.z > 3.5, 'and out on the other side');

  const row = [tank(0, 2), tank(1.5, 2), tank(0, -2)];
  const bashAll = (...entries) => {
    const wide = arena(knight(...entries), row.map((enemy) => Object.assign(enemy, { hp: 1e6 })));
    swing(wide, row[0], 1);
    return row.map((enemy) => lost(enemy) > 0);
  };
  assert.deepEqual(bashAll('walking_fortress'), [true, false, false]);
  assert.deepEqual(bashAll('big_shield'), [true, true, false]);
  assert.deepEqual(bashAll(...three('big_shield', 'barn_door')), [true, true, true]);
});

test('Knight, Juggernaut: hits against him are weaker, or ring', () => {
  const attacker = tank(0, 2);
  const taken = (choice) => {
    const fight = arena(choice, [attacker], { playerHp: 1000 });
    fight.combat.hurt('hero', 100);
    return 1000 - fight.state.playerHp;
  };
  const bare = taken(knight());
  about(taken(knight('walking_fortress')), bare * (1 - arena(knight('walking_fortress'), []).kit.passives.fortress.pct));
  assert.ok(arena(knight(...three('walking_fortress', 'big_man')), []).state.playerMaxHp > 1.4 * arena(knight(), []).state.playerMaxHp);

  const near = [tank(0, 2), tank(4, 0), tank(0, 12)];
  const ring = arena(upTo('knight', 'ringing_armor.church_bell'), near);
  for (let blow = 0; blow < 8; blow += 1) ring.combat.hurt('hero', 1, { attacker: near[0] });
  assert.equal(ring.count('ringing'), 2);
  assert.deepEqual(near.map(({ stunTimer }) => stunTimer > 0), [true, true, false]);
});

test('Knight, Juggernaut: nothing stops a charge, and a crowd makes it worse', () => {
  const pack = () => [tank(0, 2), tank(0, 3), tank(0, 4)];
  const row = pack();
  const steady = arena(upTo('knight', 'unstoppable.through_the_wall'), row);
  steady.state.combat.step = 2;
  steady.combat.begin('attack');
  steady.combat.hurt('hero', 50, { attacker: null });
  assert.equal(steady.count('shrugged-off'), 1, 'from the first step on');
  steady.combat.release('attack', row[0]);
  about(lost(row[1]), moveOf(steady, 'charge').damage * (1 + steady.kit.style.unstoppable.damagePct));
  steady.pass(steady.kit.style.unstoppable.seconds + 0.5);
  steady.combat.hurt('hero', 5);
  assert.equal(steady.count('hero-hit'), 1, 'but not for ever');

  const three_ = pack();
  const pile = arena(upTo('knight', 'pile_up.that_felt_good'), three_, { playerHp: 50 });
  pile.state.combat.step = 2;
  swing(pile, three_[0], 1);
  about(lost(three_[2]), moveOf(pile, 'charge').damage * (1 + 2 * pile.kit.style.pileUp.pct));
  assert.ok(pile.state.playerHp > 50);
});

test('Knight, Juggernaut: there and back again, everyone down in a heap, and the floor shakes', () => {
  const target = tank(0, 3);
  const again = arena(upTo('knight', 'charge_again.and_once_more'), [target]);
  swing(again, target, 6);
  assert.deepEqual(movesOf(again).slice(0, 6), ['bash1', 'bash2', 'charge', 'charge2', 'charge3', 'bash1']);

  const [light, heavy] = [tank(0.5, 2), tank(-0.5, 3, { boss: true })];
  const plow = arena(upTo('knight', 'bulldozer.stay_down'), [light, heavy]);
  plow.state.combat.step = 2;
  plow.use('attack', light);
  assert.ok(light.z > plow.hero.z, 'pushed along');
  assert.equal(heavy.z, 3, 'but nobody pushes a boss');
  const before = lost(light);
  plow.pass(0.4);
  assert.equal(lost(light) - before, plow.kit.style.plow.damage);
  assert.ok(light.stunTimer > 0);

  const around = [tank(0, 2), tank(6, 3), tank(0, 20)];
  const floor = arena(upTo('knight', 'ground_slam'), around);
  assert.equal(floor.kit.chain.at(-1).id, 'slam');
  floor.state.combat.step = floor.kit.chain.length - 1;
  swing(floor, around[0], 1);
  assert.deepEqual(around.map((enemy) => enemy.stunTimer > 0), [true, false, false]);
});

test('Knight, Juggernaut: a giant of iron, whatever key 1 does', () => {
  const [close, side] = [tank(0, 2), tank(3, -2)];
  for (const style of ['walking_fortress', 'three_stabs', 'holy_wrath']) {
    const giant = arena(knight(style, 'iron_giant'), [close, side]);
    side.hp = side.maxHp;
    assert.equal(giant.use('skill2'), 'used');
    assert.ok(giant.combat.size() > 1.3);
    giant.combat.hurt('hero', 500, { attacker: close });
    assert.equal(giant.state.playerHp, giant.state.playerMaxHp);
    swing(giant, close, 2);
    assert.equal(lost(side), 2 * giant.kit.abilities.skill2.tremor.damage, style);
    assert.ok(side.stunTimer > 0);
    giant.pass(giant.kit.abilities.skill2.seconds);
    assert.equal(giant.combat.size(), 1);
  }
});

// A Paladin whose shield of light is as full as it gets.
function paladin(choice, enemies, fields) {
  const fight = arena(choice, enemies, fields);
  fight.state.combat.light = Math.round(fight.state.playerMaxHp * fight.kit.style.light.pct) * fight.kit.style.light.layers;
  return fight;
}

test('Knight, Paladin: light heals first, and then becomes a shield', () => {
  const [target, close] = [tank(0, 3), tank(1, 4)];
  const fight = arena(knight('holy_wrath'), [target, close], { playerHp: 100 });
  fight.state.combat.step = 2;
  swing(fight, target, 1);
  const { damage, mendPct } = moveOf(fight, 'pillar');
  assert.deepEqual([lost(target), lost(close)], [damage, damage]);
  assert.equal(fight.state.playerHp, 100 + Math.round(2 * damage * mendPct));
  assert.equal(fight.state.combat.light, 0, 'nothing to spare');

  fight.state.playerHp = fight.state.playerMaxHp - 5;
  fight.state.combat.step = 2;
  swing(fight, target, 1);
  assert.equal(fight.state.playerHp, fight.state.playerMaxHp);
  assert.equal(fight.state.combat.light, Math.round(2 * damage * mendPct) - 5);
  const { light } = fight.state.combat;
  fight.combat.hurt('hero', light - 3);
  assert.equal(fight.state.playerHp, fight.state.playerMaxHp, 'the light takes it');
  fight.combat.hurt('hero', 10);
  assert.equal(fight.state.playerHp, fight.state.playerMaxHp - 7, 'until there is none left');
  for (let time = 0; time < 12; time += 1) {
    fight.state.combat.step = 2;
    swing(fight, target, 1);
  }
  assert.equal(fight.state.combat.light, Math.round(fight.state.playerMaxHp * fight.kit.style.light.pct), 'and never more than this');
});

test('Knight, Paladin: a shield that bursts, one layer after the other, and wrath while it holds', () => {
  const target = tank(0, 3);
  const burst = paladin(knight(...three('bursting_shield', 'stunning_light')), [target]);
  burst.combat.hurt('hero', burst.state.combat.light);
  assert.equal(lost(target), burst.kit.style.bursting.damage);
  assert.ok(target.stunTimer > 0);

  const layered = paladin(upTo('knight', 'double_shield.triple_shield'), [target]);
  assert.equal(layered.combat.lightLayers(), 3);
  const one = Math.round(layered.state.playerMaxHp * layered.kit.style.light.pct);
  layered.combat.hurt('hero', one);
  assert.deepEqual([layered.combat.lightLayers(), layered.count('light-broken')], [2, 1]);
  layered.combat.hurt('hero', 2 * one);
  assert.deepEqual([layered.combat.lightLayers(), layered.count('light-broken')], [0, 3]);

  const angry = paladin(knight(...three('holy_wrath', 'swift_wrath')), [target]);
  const slow = angry.combat.cooldownFor('attack');
  about(press(angry, target), moveOf(angry, 'swing1').damage * (1 + angry.kit.style.wrath.pct));
  angry.state.combat.light = 0;
  assert.equal(press(angry, target), moveOf(angry, 'swing1').damage);
  assert.ok(angry.combat.cooldownFor('attack') > slow);
});

test('Knight, Paladin: guardians strike along, and the light burns and blinds', () => {
  const [target, close] = [tank(0, 3), tank(1.5, 3.5)];
  const guarded = paladin(upTo('knight', 'second_angel.fiery_swords'), [target, close]);
  const { count, damage, harderPct } = guarded.kit.style.guards;
  assert.equal(guarded.combat.guards(), 2);
  swing(guarded, target, 1);
  const before = lost(target);
  guarded.pass(0.5);
  assert.equal(count, 2);
  about(lost(target) - before, 2 * damage * (1 + harderPct) * (1 + (guarded.kit.style.wrath?.pct ?? 0)));
  guarded.state.combat.light = 0;
  guarded.events.length = 0;
  swing(guarded, target, 1);
  guarded.pass(0.5);
  assert.equal(guarded.count('guardian-strikes'), 0, 'no light, no guardians');

  const [inside, outside] = [tank(0, 3), tank(0, 9)];
  const halo = paladin(upTo('knight', 'burning_halo.warm_light'), [inside, outside], { playerHp: 50 });
  halo.pass(2);
  about(lost(inside), 4 * halo.kit.style.halo.damage * (1 + (halo.kit.style.wrath?.pct ?? 0)));
  assert.equal(lost(outside), 0);
  assert.ok(halo.state.playerHp > 50);

  const attacker = tank(0, 2);
  const bright = paladin(upTo('knight', 'too_bright.over_their_feet'), [attacker]);
  for (let blow = 0; blow < 20; blow += 1) {
    bright.state.combat.light = 1000;
    bright.combat.hurt('hero', 1, { attacker });
  }
  assert.equal(bright.count('blinded'), 9);
  assert.ok(attacker.stunTimer > 0);
});

test('Knight, Paladin: a hammer there and back, and a dome that lets nothing in', () => {
  const [close, far, aside] = [tank(0, 3), tank(0, 10), tank(6, 3)];
  const fight = arena(upTo('knight', 'hammer_of_light.thunder_hammer'), [close, far, aside]);
  fight.state.combat.step = 3;
  fight.use('attack', close);
  fight.pass(0.2);
  const { damage } = moveOf(fight, 'hammer');
  assert.deepEqual([lost(close), lost(far)], [damage, 0], 'on its way');
  fight.pass(1.2);
  assert.deepEqual([lost(close), lost(far), lost(aside)], [2 * damage, 2 * damage, 0]);
  assert.ok(far.stunTimer > 0);

  const foes = [tank(0, 3), tank(0, 9)];
  const dome = arena(knight(...three('sanctuary', 'house_of_healing')), foes, { playerHp: 60 });
  assert.equal(dome.use('skill3'), 'used');
  dome.combat.hurt('hero', 500, { attacker: foes[1] });
  assert.equal(dome.state.playerHp, 60);
  dome.pass(dome.kit.abilities.skill3.seconds + 0.1);
  assert.equal(lost(foes[0]), 10 * dome.kit.abilities.skill3.damage);
  assert.equal(lost(foes[1]), 0);
  assert.ok(dome.state.playerHp > 100);
  dome.combat.hurt('hero', 10);
  assert.equal(dome.count('hero-hit'), 1, 'and then it is over');
});

// --- Berserker ---------------------------------------------------------------

// The first `level` levels of a few skills, in this order. One skill of a style is
// enough to fight with it, and some tests want nothing else in the way.
const berserker = knows('berserker');
const block = (entry, ...learned) => learnBlock(heroes.roster.berserker, { learned, points: 99 }, entry);

test('Berserker: the branch with the most points decides what key 1 does, move by move', () => {
  const target = tank(0, 2);
  const chain = (...entries) => {
    const fight = arena(berserker(...entries), [target]);
    swing(fight, target, 4);
    return fight.kit.chain.map(({ name }) => name).join(', ');
  };
  assert.equal(chain(), 'Chop, Chop, Heavy Swing');
  assert.equal(chain('heavy_cuts'), 'Cut, Cut, Devour');
  assert.equal(chain('iron_arm'), 'Throw, Throw, Recall');
  assert.equal(chain('rock_hard'), 'Bash, Bash, Jump');
  assert.equal(chain('heavy_cuts', 'iron_arm'), 'Cut, Cut, Devour', 'whoever was first, when they are even');
  assert.equal(chain('heavy_cuts', 'iron_arm', 'skull_splitter'), 'Throw, Throw, Recall');

  const fight = arena(berserker('heavy_cuts'), [target]);
  const next = () => fight.combat.abilityFor('attack').id;
  swing(fight, target, 2);
  assert.equal(next(), 'devour');
  fight.pass(CHAIN_SECONDS - 0.5);
  assert.equal(next(), 'devour', 'it waits for a while');
  fight.pass(1);
  assert.equal(next(), 'cut1', 'and then starts over');
  swing(fight, target, 4);
  assert.deepEqual(movesOf(fight), ['cut1', 'cut2', 'cut1', 'cut2', 'devour', 'cut1']);
  // Points that go elsewhere do not leave the hero in the middle of nothing.
  swing(fight, target, 1);
  fight.learn('rock_hard');
  assert.ok(fight.kit.chain.includes(fight.combat.abilityFor('attack')));
});

test('Berserker: a skill of another style sleeps, unless it helps a button of its own', () => {
  const blood = [...three('heavy_cuts', 'butcher')];
  const { kit: asleep } = arena(berserker(...blood, 'iron_arm'), []);
  assert.equal(asleep.passives.axes, undefined);
  const { kit: awake } = arena(berserker(...blood, 'iron_arm', 'axe_frenzy'), []);
  assert.ok(awake.passives.axes.damagePct > 0 && awake.abilities.skill2.kind === 'axeStorm');
  assert.equal(awake.style.name, 'Blood');
});

test('Berserker, Blood: cuts cost health, and Devour wins back more than that', () => {
  const pack = [tank(0, 2), tank(1, 2), tank(0, -2)];
  const fight = arena(berserker('fed'), pack, { playerHp: 100 });
  swing(fight, pack[0], 2);
  const price = Math.round(fight.state.playerMaxHp * fight.kit.chain[0].costPct);
  assert.equal(fight.state.playerHp, 100 - price * 2);
  assert.deepEqual(pack.map((enemy) => lost(enemy) > 0), [true, true, false], 'everybody in front');
  swing(fight, pack[0], 1);
  near(fight.state.playerHp, 100 - price * 2 + price * 2 * fight.kit.chain[2].devourPct);
  // It never takes the last of it.
  const brave = arena(berserker('fed'), pack, { playerHp: 1 });
  swing(brave, pack[0], 2);
  assert.equal(brave.state.playerHp, 1);
  // A room that is clear pays all debts.
  const last = foe(0, 2, { hp: 1 });
  const done = arena(berserker('fed'), [last], { playerHp: 100 });
  swing(done, last, 1);
  assert.equal(done.state.combat.owed, 0);
  assert.equal(done.state.playerHp, 100);
});

test('Berserker, Blood: heavier cuts, a hard first one, and more with every kill', () => {
  const cut = (entries, fields, enemy = tank(0, 2)) => {
    const fight = arena(berserker(...entries), [enemy, tank(1, 2)], fields);
    swing(fight, enemy, 1);
    return { fight, enemy, amount: lost(enemy) };
  };
  const plain = cut(['fed']).amount;
  const heavy = cut(['heavy_cuts']);
  near(heavy.amount, plain * (1 + heavy.fight.kit.passives.cuts.damagePct));
  const deep = cut(three('heavy_cuts', 'deep_cuts'));
  deep.fight.pass(5);
  near(lost(deep.enemy) - deep.amount, deep.fight.kit.passives.cuts.bleed.damage, 'it bleeds');

  // Three fives open the second row.
  const row = ['fed', 'fed', 'go_mad'];
  const first = cut([...row, 'first_blood']);
  near(first.amount, plain * first.fight.kit.passives.firstCut.times);
  swing(first.fight, first.enemy, 1);
  near(lost(first.enemy) - first.amount, plain, 'only the first time');
  const target = tank(0, 2);
  const beside = tank(0, -0.5);
  const spray = arena(berserker(...row, ...three('first_blood', 'blood_spray')), [target, beside]);
  swing(spray, target, 1);
  assert.ok(lost(beside) > 0, 'everybody near it');

  const dead = (count) => Array.from({ length: count }, () => foe(0, 30, { hp: 0, dead: true }));
  const hungry = (kills) => {
    const enemy = tank(0, 2);
    const fight = arena(berserker('fed'), [enemy, ...dead(kills)]);
    swing(fight, enemy, 1);
    return { fight, amount: lost(enemy) };
  };
  const { every, pct, most, size } = hungry(0).fight.kit.passives.fed;
  about(hungry(every * 2).amount, plain * (1 + pct * 2));
  about(hungry(every * (most + 9)).amount, plain * (1 + pct * most), 'it ends somewhere');
  assert.ok(hungry(every).fight.combat.size() > 1);
  near(hungry(every * most * 9).fight.combat.size() * 100, (1 + size * most) * 100);
  const endless = arena(berserker(...three('fed', 'never_full')), dead(400));
  assert.ok(endless.combat.size() <= 1 + endless.kit.passives.fed.biggest);
});

test('Berserker, Blood: faster and faster, and harder when hurt', () => {
  const row = ['fed', 'fed', 'go_mad'];
  const target = tank(0, 2, { awake: true });
  const quick = arena(berserker(...row, 'faster'), [target]);
  const calm = quick.combat.recoveryFor('attack');
  const { pct, max, seconds } = quick.kit.passives.faster;
  swing(quick, target, 30);
  near(quick.combat.recoveryFor('attack') * 1000, (calm / (1 + pct * max)) * 1000, 'as fast as it gets');
  quick.pass(seconds + 0.1);
  assert.equal(quick.combat.recoveryFor('attack'), calm);
  const steady = arena(berserker(...row, ...three('faster', 'unbroken')), [target]);
  swing(steady, target, 3);
  steady.pass(9);
  assert.equal(steady.state.combat.tempo, 3, 'as long as somebody stands');

  const deep = [...three('fed', 'big_and_fat'), 'thick_blood', 'thick_blood', 'go_mad'];
  const hit = (share) => {
    const enemy = tank(0, 2);
    const fight = arena(berserker(...deep, 'boiling_blood'), [enemy]);
    fight.state.playerHp = Math.round(fight.state.playerMaxHp * share);
    swing(fight, enemy, 1);
    return { amount: lost(enemy), fight };
  };
  const { amount: whole, fight } = hit(1);
  about(hit(0.5).amount, whole * (1 + fight.kit.passives.lowHealthPowerPct), 'half gone is enough for all of it');
  about(hit(0.2).amount, whole * (1 + fight.kit.passives.lowHealthPowerPct));

  const attacker = tank(0, 2);
  const hot = arena(berserker(...deep, ...three('boiling_blood', 'scalding')), [attacker]);
  hot.combat.hurt('hero', 5, { attacker });
  hot.pass(9);
  near(lost(attacker), hot.kit.passives.scald.damage);
});

test('Berserker, Blood: madness cuts by itself, looks for the next one, and feeds on kills', () => {
  const near2 = tank(0, 2);
  const mad = arena(berserker('go_mad'), [near2]);
  mad.use('skill1', near2);
  const { count, damage, every } = mad.kit.abilities.skill1;
  assert.equal(mad.combat.blockReason('attack', near2), 'under-way', 'nothing else to do');
  mad.pass(count * every + 0.2);
  assert.equal(lost(near2), Math.round(damage) * count);
  assert.equal(mad.combat.blockReason('attack', near2), null);

  const far = tank(0, 7);
  const hunter = arena(berserker('go_mad'), [far]);
  hunter.use('skill1', far);
  hunter.pass(1);
  assert.ok(hunter.hero.z > 4 && lost(far) > 0, 'jumped at it');
  const last = foe(0, 2, { hp: 1 });
  const alone = arena(berserker('go_mad'), [last]);
  alone.use('skill1', last);
  alone.pass(3);
  assert.equal(alone.state.combat.mad, null, 'calms down when nobody is there');

  const open = ['fed', 'fed', 'heavy_cuts', 'heavy_cuts', 'go_mad', 'thick_blood', 'thick_blood'];
  const target = tank(0, 2);
  const free = arena(berserker(...open, 'madness'), [target]);
  assert.deepEqual(free.kit.chain.map(({ kind }) => kind), ['melee', 'melee', 'melee', 'madness']);
  swing(free, target, 4);
  free.pass(2);
  assert.equal(free.count('mad-cut'), free.kit.chain[3].count);

  const safe = arena(berserker(...open, ...three('madness', 'blind_fury')), [target]);
  swing(safe, target, 4);
  safe.pass(0.2);
  const before = safe.state.playerHp;
  safe.combat.hurt('hero', 50);
  assert.equal(safe.state.playerHp, before);

  const crowd = [foe(0, 2, { hp: 1 }), foe(1, 2, { hp: 1 }), tank(0, 2.2)];
  const lust = arena(berserker(...open, 'bloodlust'), crowd);
  lust.use('skill1', crowd[0]);
  lust.pass(5);
  assert.equal(lust.count('mad-cut'), lust.kit.abilities.skill1.count + lust.kit.passives.bloodlust.cuts * 2);
  assert.equal(block('bloodlust', 'fed', 'fed', 'heavy_cuts', 'heavy_cuts', 'thick_blood', 'thick_blood', 'first_blood'), 'needs-skill');
});

test('Berserker, Thrower: axes stay where they land, and all come home through whoever is in the way', () => {
  const [far, between, beside] = [tank(0, 8), tank(0, 4), tank(5, 4)];
  const fight = arena(berserker('iron_arm'), [far, between, beside]);
  swing(fight, far, 1);
  assert.equal(lost(far), 0, 'still in the air');
  fight.pass(0.5);
  const thrown = lost(far);
  near(thrown, fight.kit.chain[0].damage * (1 + fight.kit.passives.axes.damagePct));
  swing(fight, far, 1);
  fight.pass(0.5);
  assert.equal(fight.state.combat.axes.length, 2);
  assert.ok(fight.state.combat.axes.every(({ x, z }) => Math.hypot(x, z - 8) < 1.5));
  assert.equal(lost(between), 0);
  swing(fight, far, 1);
  fight.pass(0.5);
  near(lost(between), 2 * fight.kit.chain[2].damage * (1 + fight.kit.passives.axes.damagePct), 'both of them');
  assert.deepEqual([lost(beside), fight.state.combat.axes.length], [0, 0]);

  // They come by themselves once nobody is left, and never pile up without end.
  const last = foe(0, 5, { hp: 1 });
  const over = arena(berserker('iron_arm'), [last]);
  swing(over, last, 1);
  over.pass(0.5);
  assert.equal(over.state.combat.axes.length, 1);
  over.pass(2);
  assert.equal(over.state.combat.axes.length, 0);
});

test('Berserker, Thrower: a split skull, more hands, and a strong catch', () => {
  const target = tank(0, 5);
  const lucky = arena(berserker('skull_splitter'), [target]);
  const { chance, times } = lucky.kit.passives.axes.splitter;
  for (let round = 0; round < 60; round += 1) {
    lucky.state.combat.step = 0;
    swing(lucky, target, 1);
    lucky.pass(0.3);
    if (round < 59) Object.assign(target, { x: 0, z: 5 });
  }
  const hits = lucky.events.filter(({ type }) => type === 'axe-hit');
  assert.ok(Math.abs(hits.filter(({ isLucky }) => isLucky).length - 60 * chance) <= 1, 'as often as it says');
  const blows = lucky.events.filter(({ type }) => type === 'enemy-hit').map(({ amount }) => amount);
  near(Math.max(...blows), Math.min(...blows) * times);

  const row = ['iron_arm', 'iron_arm', 'axe_frenzy'];
  const lying = (...entries) => {
    const fight = arena(berserker(...entries), [target]);
    swing(fight, target, 1);
    fight.pass(0.6);
    return fight.state.combat.axes.length;
  };
  assert.deepEqual([lying(...row), lying(...row, 'both_hands'), lying(...row, ...three('both_hands', 'three_at_once'))], [1, 2, 3]);

  const enemy = tank(0, 5);
  const grip = arena(berserker(...row, 'strong_catch'), [enemy]);
  const round = () => {
    const before = lost(enemy);
    swing(grip, enemy, 1);
    grip.pass(0.5);
    return lost(enemy) - before;
  };
  const first = round();
  round();
  round();
  const { axes } = grip.kit.passives;
  near(round(), first * ((1 + axes.damagePct + axes.grip.pct * 2) / (1 + axes.damagePct)), 'two came home');

  const plain = arena(berserker(...row), [enemy]);
  const quick = arena(berserker(...row, 'quick_hands'), [enemy]);
  assert.ok(quick.combat.recoveryFor('attack') < plain.combat.recoveryFor('attack'));
});

test('Berserker, Thrower: a third throw that splits, a second way home, and one last throw', () => {
  const open = ['iron_arm', 'iron_arm', 'skull_splitter', 'skull_splitter', 'axe_frenzy', 'quick_hands', 'quick_hands'];
  const pack = [tank(0, 6), tank(2, 6), tank(-2, 6)];
  const split = arena(berserker(...open, 'third_axe'), pack);
  assert.deepEqual(split.kit.chain.map(({ kind }) => kind), ['throw', 'throw', 'throw', 'recall']);
  split.state.combat.step = 2;
  swing(split, pack[0], 1);
  split.pass(0.6);
  assert.ok(pack.every((enemy) => lost(enemy) > 0), 'one for each');

  const [far, between] = [tank(0, 8), tank(0, 4)];
  const back = (...entries) => {
    between.hp = between.maxHp;
    const fight = arena(berserker(...open, ...entries), [far, between]);
    swing(fight, far, 1);
    fight.pass(0.5);
    fight.state.combat.step = fight.kit.chain.findIndex(({ kind }) => kind === 'recall');
    swing(fight, far, 1);
    fight.pass(0.4);
    swing(fight, far, 1);
    fight.pass(2);
    return fight.events.filter(({ type, enemy }) => type === 'enemy-hit' && enemy === between).length;
  };
  assert.equal(back('double_recall'), 3, 'home, out, and home again');
  assert.equal(back(...three('double_recall', 'triple_recall')), 5);

  const line = [tank(0, 4), tank(0, 9), tank(4, 4)];
  const last = arena(berserker(...open, ...three('last_throw', 'through_all')), line);
  last.state.combat.step = last.kit.chain.length - 1;
  swing(last, line[0], 1);
  last.pass(0.6);
  assert.deepEqual(line.map((enemy) => lost(enemy) > 0), [true, true, false]);
  const weak = (hp) => {
    const enemy = tank(0, 4, { hp });
    const fight = arena(berserker(...open, ...three('last_throw', 'executioner')), [enemy]);
    fight.state.combat.step = fight.kit.chain.length - 1;
    swing(fight, enemy, 1);
    fight.pass(0.6);
    return hp - enemy.hp;
  };
  assert.ok(weak(4e5) > weak(1e6) * 1.5, 'much more for the weak');
});

test('Berserker, Thrower: a storm of axes that all come home', () => {
  const pack = [tank(0, 5), tank(3, 5), tank(-6, 0)];
  const fight = arena(berserker('axe_frenzy'), pack);
  fight.use('skill2', pack[0]);
  assert.equal(fight.combat.blockReason('attack', pack[0]), 'under-way');
  const { seconds, every } = fight.kit.abilities.skill2;
  fight.pass(seconds + 0.3);
  assert.ok(pack.every((enemy) => lost(enemy) > 0), 'the whole room');
  const { length } = fight.state.combat.axes;
  assert.ok(Math.abs(length - seconds / every) <= 2, `${length} axes on the floor`);
  fight.pass(1);
  assert.equal(fight.state.combat.axes.length, 0);
  assert.equal(fight.events.findLast(({ type }) => type === 'axes-caught').count, length);
  // Nobody needs an endless floor full of them.
  const target = tank(0, 5);
  const long = arena(berserker(...three('axe_frenzy', 'no_end'), 'iron_arm', 'both_hands'), [target]);
  long.use('skill2', target);
  long.pass(long.kit.abilities.skill2.seconds + 0.3);
  assert.ok(long.state.combat.axes.length <= MOST_AXES);
});

test('Berserker, Earthshaker: a stone for everyone a bash hits, and a jump that spends them', () => {
  const pack = [tank(0, 2), tank(1, 2), tank(-1, 2)];
  const jump = (stones) => {
    const enemy = tank(0, 2);
    const fight = arena(berserker('rock_hard'), [enemy, tank(0, 40)]);
    Object.assign(fight.state.combat, { stones, step: 2 });
    swing(fight, enemy, 1);
    const { radius } = fight.events.find(({ type }) => type === 'jump-landed');
    return { fight, amount: lost(enemy), radius };
  };
  const fight = arena(berserker('rock_hard'), pack);
  swing(fight, pack[0], 1);
  assert.equal(fight.state.combat.stones, 3);
  swing(fight, pack[0], 1);
  assert.equal(fight.state.combat.stones, MOST_STONES, 'no more than that');
  swing(fight, pack[0], 1);
  assert.equal(fight.state.combat.stones, 0);

  const [light, heavy] = [jump(0), jump(5)];
  const { perStone } = light.fight.kit.chain[2];
  near(heavy.amount, light.amount * (1 + perStone.pct * 5));
  near(heavy.radius * 100, (light.radius + perStone.radius * 5) * 100);

  const rock = arena(berserker('rock_hard'), []);
  rock.state.combat.stones = 4;
  rock.combat.hurt('hero', 50);
  near(rock.state.playerMaxHp - rock.state.playerHp, 50 * (1 - rock.kit.style.rock.pct * 4));
  const attacker = tank(0, 2);
  const sharp = arena(berserker(...three('rock_hard', 'sharp_edges')), [attacker]);
  sharp.state.combat.stones = 5;
  sharp.combat.hurt('hero', 5, { attacker });
  assert.ok(lost(attacker) > 0);
});

test('Berserker, Earthshaker: a head start, a third bash, and skulls that ring', () => {
  const row = ['rock_hard', 'rock_hard', 'boulder'];
  const target = tank(0, 2);
  const ready = arena(berserker(...row, 'head_start'), [target]);
  ready.combat.kitChanged();
  assert.equal(ready.state.combat.stones, ready.kit.style.start.stones);
  assert.equal(ready.combat.abilityFor('attack').kind, 'jump', 'it opens the fight');
  swing(ready, target, 4);
  assert.deepEqual(movesOf(ready), ['jump', 'bash1', 'bash2', 'jump']);
  const bare = arena(berserker(...row, ...three('head_start', 'leftovers')), [target]);
  bare.combat.kitChanged();
  swing(bare, target, 1);
  assert.equal(bare.state.combat.stones, bare.kit.style.keepsStones);

  const third = arena(berserker(...row, 'third_bash'), [target]);
  assert.deepEqual(third.kit.chain.map(({ id }) => id), ['bash1', 'bash2', 'bash3', 'jump']);

  const crowd = [tank(0, 2), tank(0, -2)];
  const ring = arena(berserker(...three('skull_bash', 'ringing_skulls')), crowd);
  for (let count = 0; count < 40; count += 1) {
    ring.state.combat.step = 0;
    swing(ring, crowd[0], 1);
  }
  assert.ok(Math.abs(ring.count('skull-bash') - 40 * ring.kit.style.skull.chance) <= 1);
  assert.ok(crowd.every(({ stunTimer }) => stunTimer > 0), 'everybody near it');
});

test('Berserker, Earthshaker: a boulder flattens everyone in its way, and more of them follow', () => {
  const row = [tank(0, 9), tank(0.5, 4), tank(6, 4)];
  const one = arena(berserker('boulder'), row);
  one.use('skill3', row[0]);
  assert.ok(row.every((enemy) => lost(enemy) === 0), 'it has to get there');
  one.pass(1);
  assert.deepEqual(row.map((enemy) => lost(enemy) > 0 && enemy.stunTimer > 0), [true, true, false]);
  const open = ['rock_hard', 'rock_hard', 'boulder'];
  const boulders = (...entries) => {
    const fight = arena(berserker(...open, ...entries), [tank(0, 5)]);
    fight.use('skill3', fight.combat.pickTarget('skill3'));
    fight.pass(2);
    return fight.count('boulder');
  };
  assert.deepEqual([boulders(), boulders('two_boulders'), boulders(...three('two_boulders', 'three_boulders'))], [1, 2, 3]);
  const target = tank(0, 5);
  const hot = arena(berserker(...three('boulder', 'fire_rock')), [target]);
  hot.use('skill3', target);
  hot.pass(0.6);
  assert.ok(target.burnTimer > 0);
});

test('Berserker, Earthshaker: wider, heavier, and straight up again', () => {
  const open = ['rock_hard', 'rock_hard', 'skull_bash', 'skull_bash', 'boulder', 'third_bash', 'third_bash'];
  const land = (entries, stones = 0) => {
    const enemies = [tank(0, 2), tank(0, 40)];
    const fight = arena(berserker(...open, ...entries), enemies);
    Object.assign(fight.state.combat, { stones, step: fight.kit.chain.findIndex(({ kind }) => kind === 'jump') });
    swing(fight, enemies[0], 1);
    return {
      fight, enemy: enemies[0], amount: lost(enemies[0]), landing: fight.events.find(({ type }) => type === 'jump-landed'),
    };
  };
  const plain = land([]);
  const wide = land(['earthquake']);
  near(wide.landing.radius * 100, plain.landing.radius * (1 + wide.fight.kit.style.wider) * 100);
  const shaking = land(three('earthquake', 'long_quake'));
  const before = lost(shaking.enemy);
  shaking.fight.pass(1.2);
  assert.ok(lost(shaking.enemy) > before && shaking.enemy.slowTimer > 0, 'the floor goes on');

  const five = land([], 5);
  const full = land(['full_weight'], 5);
  near(full.amount, five.amount * full.fight.kit.style.full.times);
  assert.equal(land(['full_weight'], 4).landing.isFull, false);
  const crater = land(three('full_weight', 'deep_crater'), 5);
  assert.ok(crater.enemy.rootTimer > 0, 'nobody gets out');

  const twice = land(['second_jump'], 5);
  assert.equal(twice.fight.combat.abilityFor('attack').id, 'jump2');
  swing(twice.fight, twice.enemy, 1);
  const landings = twice.fight.events.filter(({ type }) => type === 'jump-landed');
  assert.deepEqual(landings.map(({ stones }) => stones), [5, 5], 'with as many stones as the first');
  assert.equal(land(three('second_jump', 'third_jump')).fight.kit.chain.at(-1).id, 'jump3');
});

// --- Beastmaster -------------------------------------------------------------

test('Beastmaster, Pack: beasts that bite with you, draw blood, or feed', () => {
  const bites = (entry, fields) => {
    const enemy = tank(0, 5);
    const fight = arena(upTo('beastmaster', entry), [enemy], fields);
    const { packStrikeEvery } = fight.kit.passives;
    swing(fight, enemy, packStrikeEvery * 2);
    return { fight, enemy, bitten: fight.events.filter(({ label }) => label === 'second-bite').length };
  };
  assert.equal(bites('second_bite').bitten, 2);
  assert.ok(bites('second_bite.blood_scent').enemy.bleedTimer > 0);
  assert.ok(bites('second_bite.hungry', { playerHp: 20 }).fight.state.playerHp > 20);
});

test('Beastmaster, Pack: a leap at the throat, to the ground, or on to the next', () => {
  const target = tank(0, 9);
  const throat = arena(upTo('beastmaster', 'go_for_the_throat'), [target]);
  const [wolf] = throat.state.companions;
  throat.use('skill1', target);
  near(lost(target), heroes.companions.wolf.damage * throat.kit.abilities.skill1.beastPct);
  assert.equal(wolf.z, 9);
  throat.combat.hurt(wolf, 9999);
  throat.state.actionCooldowns.skill1 = 0;
  assert.equal(throat.use('skill1', target), 'no-beasts');

  const prey = tank(0, 9);
  const down = arena(upTo('beastmaster', 'go_for_the_throat.bring_them_down'), [prey]);
  down.use('skill1', prey);
  assert.equal(prey.stunTimer, down.kit.abilities.skill1.stun.seconds);

  const row = [foe(0, 6, { hp: 1 }), foe(3, 6, { hp: 1 }), foe(6, 6, { hp: 1 }), tank(9, 6), tank(12, 6)];
  const hunt = arena(upTo('beastmaster', 'go_for_the_throat.chain_hunt'), row);
  hunt.use('skill1', row[0]);
  hunt.pass(2);
  assert.equal(hunt.count('pounce'), 1 + hunt.kit.abilities.skill1.hunts);
});

test('Beastmaster, Pack: wolves for a while, wolves that stay, or a howl', () => {
  const stampede = arena(upTo('beastmaster', 'stampede'), [tank(0, 5)]);
  stampede.use('signature');
  assert.equal(stampede.state.companions.length, 2 + stampede.kit.abilities.signature.extraBeasts.count);
  for (let step = 0; step < 90; step += 1) stampede.combat.updateCompanions(0.1, []);
  assert.equal(stampede.state.companions.length, 2);
  stampede.combat.roomCleared();
  assert.equal(stampede.state.companions.length, 2, 'they never come back');

  const stay = arena(upTo('beastmaster', 'stampede.they_stay'), [tank(0, 5)]);
  for (let call = 0; call < 4; call += 1) {
    stay.state.actionCooldowns.signature = 0;
    stay.use('signature');
    for (let step = 0; step < 90; step += 1) stay.combat.updateCompanions(0.1, []);
  }
  assert.equal(stay.state.companions.length, 2 + stay.kit.abilities.signature.extraBeasts.most);
  // A run that is saved with them goes on with them.
  const kinds = stay.state.companions.map(({ kind }) => kind);
  stay.combat.resetCompanions(kinds);
  assert.deepEqual(stay.state.companions.map(({ kind }) => kind).sort(), kinds.sort());

  const target = tank(0, 5);
  const howl = arena(upTo('beastmaster', 'stampede.howl'), [target]);
  const blow = () => {
    const before = lost(target);
    howl.state.actionCooldowns.skill1 = 0;
    howl.use('skill1', target);
    const bites = howl.events.filter(({ label }) => label === 'pounce').at(-1).amount;
    assert.ok(lost(target) > before);
    return bites;
  };
  howl.learn(...upTo('beastmaster', 'stampede.howl').learned, 'go_for_the_throat');
  const calm = blow();
  howl.use('signature');
  assert.ok(blow() > calm * 1.1);
});

test('Beastmaster, Pack: an alpha, two of them, or one that shields its rider', () => {
  const pack = arena(upTo('beastmaster', 'stampede'), []);
  const [wolf] = pack.state.companions;
  const { maxHp } = wolf;
  wolf.hp = Math.round(maxHp / 2);
  pack.learn(...upTo('beastmaster', 'alpha').learned);
  near(wolf.maxHp, maxHp * 1.6);
  near(wolf.hp, wolf.maxHp / 2, 'as hurt as before, but bigger');

  const two = arena(upTo('beastmaster', 'alpha.two_of_a_kind'), []);
  assert.deepEqual(two.state.companions.map(({ kind }) => kind), ['wolf', 'mate']);

  const rider = arena(upTo('beastmaster', 'alpha.wolf_rider'), []);
  rider.combat.hurt('hero', 20);
  const { share } = rider.kit.passives.guardian;
  near(rider.state.playerMaxHp - rider.state.playerHp, 20 * (1 - share));
  near(rider.state.companions[0].maxHp - rider.state.companions[0].hp, 20 * share);
});

test('Beastmaster, Forest: healing for everyone, growth, or a bond', () => {
  const shared = arena(upTo('beastmaster', 'shared_healing'), []);
  assert.equal(shared.use('heal'), 'hp-full');
  const [wolf] = shared.state.companions;
  shared.combat.hurt(wolf, 20);
  assert.equal(shared.use('heal'), 'used', 'also when only the beasts are hurt');
  assert.equal(wolf.hp, wolf.maxHp);
  shared.combat.hurt('hero', 20);
  near(shared.state.playerMaxHp - shared.state.playerHp, 20 * shared.kit.passives.sharedHealing.damageTakenMult);

  const growth = arena(upTo('beastmaster', 'shared_healing.wild_growth'), []);
  assert.equal(growth.use('heal'), 'used', 'worth it with nobody hurt');
  assert.equal(growth.state.combat.growth, growth.kit.passives.wildGrowth.seconds);

  const enemy = tank(0, 2);
  const bond = arena(upTo('beastmaster', 'shared_healing.life_bond'), [enemy], { playerHp: 20 });
  bond.pass(8);
  assert.ok(lost(enemy) > 0 && bond.state.playerHp > 20);
});

test('Beastmaster, Forest: thorns that hold a few, a hedge, or poison', () => {
  const crowd = Array.from({ length: 5 }, (_, index) => tank(index * 0.4, 5));
  const snare = arena(upTo('beastmaster', 'thorn_snare'), crowd);
  const { count } = snare.kit.abilities.skill2.snare;
  snare.use('skill2', crowd[0]);
  assert.equal(crowd.filter(({ stunTimer }) => stunTimer > 3).length, count);
  snare.pass(1);
  assert.equal(crowd.filter(({ stunTimer }) => stunTimer > 0).length, count, 'nobody else is caught later');

  const late = tank(0, 12);
  const hedge = arena(upTo('beastmaster', 'thorn_snare.hedge'), [late]);
  assert.equal(hedge.use('skill2'), 'used');
  hedge.pass(1);
  assert.equal(late.stunTimer, 0);
  late.z = 3;
  hedge.pass(0.6);
  assert.ok(late.stunTimer > 0, 'whoever steps in');

  const target = tank(0, 5);
  const poison = arena(upTo('beastmaster', 'thorn_snare.poison_thorns'), [target]);
  poison.use('skill2', target);
  assert.ok(target.poisonTimer > 0);
});

test('Beastmaster, Forest: thicker hides that draw enemies, or get up again', () => {
  const plain = arena({ heroId: 'beastmaster' }, []).state.companions[0].maxHp;
  const hide = arena(upTo('beastmaster', 'thick_hide'), []);
  near(hide.state.companions[0].maxHp, plain * (1 + hide.kit.passives.beastHpPct));

  const enemy = tank(0, 1);
  const look = arena(upTo('beastmaster', 'thick_hide.look_at_me'), [enemy]);
  const [wolf] = look.state.companions;
  Object.assign(wolf, { x: 0, z: 5 });
  assert.deepEqual(look.combat.victimsFor(enemy), [wolf], 'though the hero is closer');
  look.combat.hurt(wolf, 1e9);
  assert.deepEqual(look.combat.victimsFor(enemy), ['hero']);

  const back = arena(upTo('beastmaster', 'thick_hide.back_on_its_feet'), []);
  const [fallen] = back.state.companions;
  back.combat.hurt(fallen, 1e9);
  const { seconds, hpPct } = back.kit.passives.beastsReturn;
  back.pass(seconds - 0.3);
  assert.equal(isActive(fallen), false);
  back.pass(0.5);
  assert.equal(isActive(fallen), true);
  near(fallen.hp, fallen.maxHp * hpPct);
});

test('Beastmaster, Forest: a stag that heals, fights, or is only a spirit', () => {
  const stag = arena(upTo('beastmaster', 'forest_guardian'), [], { playerHp: 20 });
  assert.deepEqual(stag.state.companions.map(({ kind }) => kind), ['wolf', 'stag']);
  for (let step = 0; step < 100; step += 1) stag.combat.updateCompanions(0.05, []);
  assert.ok(stag.state.playerHp > 20);
  const full = arena(upTo('beastmaster', 'forest_guardian'), []);
  for (let step = 0; step < 100; step += 1) full.combat.updateCompanions(0.05, []);
  assert.equal(full.count('mended'), 0, 'nothing to heal');

  const enemy = tank(0, 3);
  const great = arena(upTo('beastmaster', 'forest_guardian.great_stag'), [enemy]);
  great.state.companions.find(({ kind }) => kind === 'wolf').down = true;
  great.pass(6);
  assert.ok(lost(enemy) > 0 && great.events.some(({ companion, type }) => type === 'enemy-hit' && companion.kind === 'stag'));
  assert.ok(Math.hypot(enemy.x, enemy.z) > 3.5, 'thrown aside');

  const spirit = arena(upTo('beastmaster', 'forest_guardian.spirit_stag'), []);
  const ghost = spirit.state.companions.find(({ kind }) => kind === 'stag');
  spirit.combat.hurt(ghost, 9999);
  assert.equal(isActive(ghost), true);
  spirit.combat.hurt('hero', 20);
  near(spirit.state.playerMaxHp - spirit.state.playerHp, 20 * (1 - spirit.kit.companions.stag.shelter.pct));
  Object.assign(ghost, { x: 40, z: 40 });
  const { playerHp } = spirit.state;
  spirit.combat.hurt('hero', 20);
  near(playerHp - spirit.state.playerHp, 20, 'too far from it');
});

test('Beastmaster, Hunt: a longer shot, best from afar, or faster', () => {
  const target = tank(0, 10);
  assert.equal(arena({ heroId: 'beastmaster' }, [target]).use('attack', target), 'out-of-range');
  assert.equal(arena(upTo('beastmaster', 'long_shot'), [target]).use('attack', target), 'used');

  const [far, close] = [tank(0, 10), tank(0, 1)];
  const sniper = arena(upTo('beastmaster', 'long_shot.sniper'), [far, close]);
  swing(sniper, far, 1);
  swing(sniper, close, 1);
  assert.ok(lost(far) > lost(close) * 1.2);

  const rapid = arena(upTo('beastmaster', 'long_shot.rapid_fire'), []);
  assert.ok(rapid.combat.cooldownFor('attack') < arena({ heroId: 'beastmaster' }, []).combat.cooldownFor('attack') * 0.9);
});

test('Beastmaster, Hunt: a volley, a rain that follows, or one great bolt', () => {
  const crowd = [tank(0, 6), tank(1, 6), tank(7, 6)];
  const volley = arena(upTo('beastmaster', 'volley'), crowd);
  volley.use('skill3', crowd[0]);
  const { seconds, every, damage } = volley.kit.abilities.skill3;
  volley.pass(seconds + 0.1);
  near(lost(crowd[0]), damage * Math.round(seconds / every));
  assert.equal(lost(crowd[2]), 0);

  const runner = tank(0, 6);
  const rain = arena(upTo('beastmaster', 'volley.hunting_rain'), [runner]);
  rain.use('skill3', runner);
  rain.pass(1);
  const before = lost(runner);
  runner.x = 5;
  rain.pass(2.5);
  assert.ok(lost(runner) > before, 'it goes after them');

  const row = [tank(0, 6), tank(2, 6), tank(5, 6)];
  const bolt = arena(upTo('beastmaster', 'volley.one_big_bolt'), row);
  bolt.use('skill3', row[0]);
  assert.deepEqual(row.map((enemy) => lost(enemy) > 0 && enemy.stunTimer > 0), [true, true, false], 'all at once');
});

test('Beastmaster, Hunt: through them, split in three, or nailed to the spot', () => {
  const row = [tank(0, 5), tank(0, 8), tank(0, 3), tank(4, 8)];
  const shot = arena(upTo('beastmaster', 'piercing_bolt'), row);
  shot.use('attack', row[0]);
  assert.deepEqual(row.map((enemy) => lost(enemy) > 0), [true, true, false, false]);
  near(lost(row[1]), lost(row[0]) * shot.kit.abilities.attack.pierce.pct);

  const fan = [tank(0, 5), tank(0, 9), tank(2.2, 8.5), tank(-2.2, 8.5)];
  arena(upTo('beastmaster', 'piercing_bolt.split_shot'), fan).use('attack', fan[0]);
  assert.ok(fan.every((enemy) => lost(enemy) > 0));

  const target = tank(0, 5);
  const pinned = arena(upTo('beastmaster', 'piercing_bolt.pinned'), [target]);
  swing(pinned, target, 1);
  assert.equal(target.rootTimer, pinned.kit.abilities.attack.pin.seconds);
  target.rootTimer = 0;
  swing(pinned, target, 1);
  assert.equal(target.rootTimer, 0, 'not again so soon');
});

test('Beastmaster, Hunt: a mark, worse with every shot, or on everyone', () => {
  const marked = tank(0, 5);
  const mark = arena(upTo('beastmaster', 'hunters_mark'), [marked]);
  swing(mark, marked, 1);
  const { damage, damagePct = 0, vsFarPct = 0, range } = mark.kit.abilities.attack;
  near(lost(marked), damage * (1 + damagePct + vsFarPct * (5 / range) + mark.kit.passives.markPct));
  assert.equal(mark.count('marked'), 1);

  const prey = tank(0, 5);
  const hunt = arena(upTo('beastmaster', 'hunters_mark.prey'), [prey]);
  swing(hunt, prey, 6);
  const blows = hunt.events.filter(({ type }) => type === 'enemy-hit').map(({ amount }) => amount);
  assert.ok(blows.at(-1) > blows[0]);

  const crowd = [tank(0, 5), tank(4, 5)];
  const season = arena(upTo('beastmaster', 'hunters_mark.open_season'), crowd);
  const [wolf] = season.state.companions;
  swing(season, crowd[0], 1);
  Object.assign(wolf, { x: 4, z: 4.5, cooldown: 0 });
  season.combat.updateCompanions(0.05, [crowd[1]]);
  for (let step = 0; step < 60 && lost(crowd[1]) === 0; step += 1) season.combat.updateCompanions(0.05, [crowd[1]]);
  near(lost(crowd[1]), heroes.companions.wolf.damage * (1 + season.kit.passives.markPct));
});
