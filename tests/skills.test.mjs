// What each skill does, at its first level and as either of its two versions. The
// numbers come from data/heroes, so tuning one never needs a change here.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { isActive } from '../src/game/companions.js';
import { learnedInTurn } from '../src/game/heroes.js';
import { learnBlock, normalizeLearned } from '../src/game/skill-tree.js';
import { MOST_AXES, MOST_STONES, MOST_TREMOR } from '../src/game/style-berserker.js';
import { PARRY_USES } from '../src/game/style-knight.js';
import { CHAIN_SECONDS } from '../src/game/styles.js';
import { WORLD_DATA } from '../src/world-data.js';
import {
  arena, foe, heroes, lost, upTo,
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
// A skill of another branch, after enough in the first one to go on fighting that way.
const besides = (heroId, style, entry) => ({
  heroId, learned: normalizeLearned(heroes.roster[heroId], [...upTo(heroId, style, 3).learned, ...upTo(heroId, entry).learned]),
});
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
  const fight = arena(upTo('mage', 'dragon_breath'), [ahead, beside, behind]);
  assert.equal(fight.use('skill1', ahead), 'used');
  fight.pass(1);
  assert.equal(fight.use('attack', ahead), 'under-way', 'no breath left for anything else');
  const { seconds, every, damage } = fight.kit.abilities.skill1;
  fight.pass(seconds);
  assert.ok(lost(ahead) >= (seconds / every) * Math.floor(damage), `${lost(ahead)}`);
  assert.ok(ahead.flames >= 4 && beside.flames >= 4);
  assert.equal(lost(behind), 0);
  assert.equal(fight.combat.abilityFor('attack').id, 'fireball');

  const round = arena(upTo('mage', 'dragon_breath.three_heads'), [ahead, behind]);
  round.use('skill1', ahead);
  round.pass(1);
  assert.ok(lost(behind) > 0);
  // In another style it still burns, and key 1 goes on as before.
  const cold = arena(besides('mage', 'ice_armor', 'dragon_breath'), [tank(0, 6)]);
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
  const fight = arena(upTo('mage', 'blizzard'), [close, far, boss]);
  const { radius, seconds, chill } = fight.kit.abilities.skill2;
  assert.equal(fight.use('skill2'), 'used');
  fight.pass(chill.after);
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

  const { below } = arena(upTo('mage', 'clean_break'), []).kit.style.cleanBreak;
  const [weak, strong] = [below - 0.05, below + 0.05].map((share) => {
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
  const { damage, seconds, learns } = moveOf(fight, 'rewind');
  swing(fight, target, 2);
  about(press(fight, target), damage + 2 * pulse);
  assert.equal(lost(other), damage, 'everyone in the room');
  swing(fight, target, 2);
  about(press(fight, target), damage + 4 * pulse, 'the first two are not forgotten yet');
  fight.pass(seconds + learns.most + 0.5);
  fight.state.combat.step = 2;
  about(press(fight, target), damage, 'but now they are');

  // It remembers more with every Rewind of a fight, and forgets that when the fight is over.
  const back = (rewinds) => {
    const slow = arena(mage('echo'), [target]);
    slow.state.combat.rewinds = rewinds;
    swing(slow, target, 2);
    slow.pass(seconds + learns.seconds);
    slow.state.combat.step = 2;
    return press(slow, target);
  };
  about(back(0), damage, 'the first one is a slow start');
  assert.ok(back(3) > damage + pulse, 'the fourth remembers it all');
  const over = arena(mage('echo'), [target]);
  over.state.combat.step = 2;
  press(over, target);
  assert.equal(over.state.combat.rewinds, 1);

  // It does everything again already, so its echo is weaker than that of any other spell.
  const twice = arena(mage('echo'), [target]);
  const { echo } = twice.kit.passives;
  assert.ok(echo.rewindPct < echo.pct);
  swing(twice, target, 2);
  twice.state.combat.spellCount = echo.every - 1;
  const from = twice.events.length;
  swing(twice, target, 1);
  twice.pass(0.6);
  const rewound = twice.events.slice(from).filter(({ type, ability }) => type === 'enemy-hit' && ability?.kind === 'rewind').map(({ amount }) => amount);
  assert.equal(rewound.length, 2);
  near(rewound[1], rewound[0] * echo.rewindPct);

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
  undo.combat.hurt('hero', 40, {});
  const wound = undo.state.playerMaxHp - undo.state.playerHp;
  undo.state.combat.step = 2;
  const hit = press(undo, fresh);
  near(undo.state.playerMaxHp - undo.state.playerHp, wound * (1 - undo.kit.passives.rewind.undoPct));
  about(hit, moveOf(undo, 'rewind').damage + wound * undo.kit.passives.rewind.paybackPct);
  undo.state.combat.step = 2;
  about(press(undo, fresh), moveOf(undo, 'rewind').damage, 'only once');
});

test('a move borrowed from another branch brings nothing of the blow it replaces', () => {
  const { rewind } = arena(besides('mage', 'triple_bolt', 'fast_forward'), []).kit.loaned;
  assert.deepEqual([rewind.flames, rewind.splits], [undefined, undefined], 'no fire');
  const { rewind: cold } = arena(besides('mage', 'ring_of_ice', 'fast_forward'), []).kit.loaned;
  assert.deepEqual([cold.cold, cold.slowSeconds], [undefined, undefined], 'and no ice');
  const { perfect } = arena(besides('knight', 'coiled_spring', 'riposte'), []).kit.loaned;
  assert.equal(perfect.stun, undefined);
});

test('Mage, Time: racing ahead, and all of it again at the end', () => {
  for (const [style, move] of [['undo', 'pulse1'], ['triple_bolt', 'bolt1']]) {
    const target = tank(0, 5);
    const fight = arena(besides('mage', style, 'fast_forward'), [target]);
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

    // Whoever takes the stairs meanwhile starts afresh below.
    fight.state.actionCooldowns.skill3 = 0;
    assert.equal(fight.use('skill3'), 'used');
    fight.combat.leaveBehind();
    fight.pass(fight.kit.abilities.skill3.seconds + 0.5);
    assert.equal(fight.count('rewind'), 1);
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
  const { times } = more.kit.passives.tryAgain;
  assert.equal(times, 2);
  for (let blow = 0; blow <= times; blow += 1) more.combat.hurt('hero', 1e6, { attacker });
  assert.deepEqual([more.count('time-jumped'), more.count('hero-down')], [times, 1]);
});

// --- Knight ------------------------------------------------------------------

const knight = knows('knight');

test('Knight: three ways to fight, and the first skill decides', () => {
  const chain = (...entries) => arena(knight(...entries), []).kit.chain.map(({ name }) => name).join(', ');
  assert.equal(chain(), 'Cut, Cut, Wide Slash');
  assert.equal(chain('parry'), 'Stab, Slash, Perfect Blow');
  assert.equal(chain('coiled_spring'), 'Bash, Bash, Slam');
  assert.equal(chain('blinding'), 'Swing, Swing, Pillar of Light');
});

test('Knight, Duelist: a perfect blow is worth several others, and three stabs come at once', () => {
  const [target, other] = [tank(0, 2), tank(1, 2)];
  const fight = arena(knight('parry'), [target, other]);
  assert.deepEqual([press(fight, target), press(fight, target), press(fight, target)], ['stab', 'slash', 'perfect'].map((id) => moveOf(fight, id).damage));
  assert.equal(lost(other), moveOf(fight, 'slash').damage, 'only the slash hits more than one');

  const boss = tank(0, 2, { boss: true });
  const slayer = arena(knight('parry'), [boss]);
  swing(slayer, boss, 2);
  assert.equal(press(slayer, boss), moveOf(slayer, 'perfect').wardenDamage, 'bosses have a weak spot, too');

  const row = [tank(0, 2), tank(1, 2)];
  const stabs = arena(knight(...three('three_stabs', 'three_slashes')), row);
  stabs.use('attack', row[0]);
  stabs.pass(0.4);
  assert.deepEqual(row.map(lost), [3 * moveOf(stabs, 'stab').damage, 0], 'a stab goes for one');
  swing(stabs, row[0], 1);
  stabs.pass(0.4);
  assert.equal(lost(row[1]), 3 * moveOf(stabs, 'slash').damage);
});

test('Knight, Duelist: luck turns some hits aside, and earns nothing', () => {
  const attacker = tank(0, 2);
  const guard = arena(knight('parry'), [attacker]);
  const { chance, damage } = guard.kit.passives.parry;
  const turned = () => guard.count('parried');
  for (let blow = 0; blow < 100; blow += 1) {
    guard.state.playerHp = guard.state.playerMaxHp;
    guard.combat.hurt('hero', 10, { attacker });
  }
  near(turned(), 100 * chance, 'as many as the skill says:');
  assert.equal(guard.count('hero-hit'), 100 - turned());
  assert.equal(lost(attacker), turned() * damage);

  const stunned = arena(knight(...three('parry', 'not_even_close')), [attacker]);
  while (stunned.count('parried') === 0) stunned.combat.hurt('hero', 1, { attacker });
  assert.ok(attacker.stunTimer > 0);

  // Without the skill there is still a little luck, and none of it is worth a reward.
  const plain = arena(knight('three_stabs'), [attacker]);
  const { luck } = plain.kit.style;
  for (let blow = 0; blow < 100; blow += 1) {
    plain.state.playerHp = plain.state.playerMaxHp;
    plain.combat.hurt('hero', 10, { attacker });
  }
  near(plain.count('parried'), 100 * luck);
  assert.ok(plain.events.filter(({ type }) => type === 'parried').every(({ isTimed }) => !isTimed));
  assert.equal(plain.state.combat.reward, 0);
});

// A Duelist who has just parried a blow in time.
function parriedInTime(choice, foes) {
  const fight = arena(choice, foes);
  assert.equal(fight.use('interrupt'), 'used');
  fight.combat.hurt('hero', 10, { attacker: foes[0] });
  return fight;
}
const casting = (fields = {}) => ({ kind: 'cast', remaining: 5, interruptible: true, ...fields });

test('Knight, Duelist: for as long as the sword is up, nothing lands and key 1 waits', () => {
  const target = tank(0, 2);
  const fight = arena(knight('three_stabs'), [target]);
  const { seconds, cooldown } = fight.kit.abilities.interrupt;
  assert.equal(fight.use('interrupt'), 'used');
  assert.equal(fight.combat.blockReason('attack', target), 'parrying');
  fight.pass(seconds - 0.05);
  fight.combat.hurt('hero', 10, { attacker: target });
  assert.deepEqual([fight.state.playerHp, fight.count('hero-hit')], [fight.state.playerMaxHp, 0]);
  assert.equal(fight.combat.blockReason('attack', target), null, 'a good parry frees key 1 at once');

  const late = arena(knight('three_stabs'), [target]);
  late.use('interrupt');
  late.pass(seconds + 0.05);
  assert.equal(late.combat.blockReason('attack', target), null, 'the sword is down');
  // The first blow that luck does not turn aside.
  while (late.count('hero-hit') === 0) late.combat.hurt('hero', 1, { attacker: target });
  assert.equal(late.state.combat.reward, 0);
  assert.equal(late.combat.blockReason('interrupt'), 'cooldown');
  late.pass(cooldown - seconds);
  assert.equal(late.combat.blockReason('interrupt'), null);
});

test('Knight, Duelist: nothing makes a parry ready sooner', () => {
  const plain = arena(knight('three_stabs'), []);
  const geared = arena(knight('three_stabs'), [], {}, { gear: { relic: { itemId: 'frostRune', value: 30 } } });
  assert.equal(geared.combat.cooldownFor('interrupt'), plain.kit.abilities.interrupt.cooldown);
});

const nextMove = ({ combat }) => combat.abilityFor('attack').id;

test('Knight, Duelist: F goes around what a good parry is used for, and it stays picked', () => {
  const target = tank(0, 2);
  const fight = arena(knight('three_stabs'), [target]);
  const { combat } = fight.state;
  assert.equal(combat.picked, 'perfect');
  const around = PARRY_USES.map(() => {
    assert.equal(fight.combat.pickUse(), true);
    return combat.picked;
  });
  assert.deepEqual(around, ['spellBreaker', 'shieldSlam', 'perfect']);
  // Also with the sword up, and by name.
  fight.use('interrupt');
  assert.equal(fight.combat.pickUse('shieldSlam'), true);
  fight.combat.hurt('hero', 10, { attacker: target });
  press(fight, target);
  assert.deepEqual([combat.picked, combat.reward], ['shieldSlam', 0]);
  assert.equal(fight.combat.pickUse('haircut'), false);
  assert.equal(combat.picked, 'shieldSlam');
  assert.equal(arena(knight('thick_plates'), []).combat.pickUse(), false, 'nobody else has anything to pick');
});

test('Knight, Duelist: a good parry is worth a Perfect Blow right away', () => {
  const target = tank(0, 2);
  const fight = parriedInTime(knight('parry'), [target]);
  assert.equal(nextMove(fight), 'perfect');
  const { damage } = moveOf(fight, 'perfect');
  const before = lost(target);
  press(fight, target);
  assert.equal(lost(target) - before, damage);
  assert.deepEqual([fight.state.combat.reward, fight.state.combat.step, nextMove(fight)], [0, 0, 'stab'], 'once, and the chain goes on where it was');

  // When the next blow is a perfect one anyway, the reward waits for the one after it.
  const show = parriedInTime(upTo('knight', 'encore'), [target]);
  show.state.combat.extra = { harderPct: 0.5 };
  const extra = lost(target);
  press(show, target);
  about(lost(target) - extra, moveOf(show, 'perfect').damage * 1.5);
  assert.ok(show.state.combat.reward > 0);
  press(show, target);
  assert.deepEqual([movesOf(show).slice(-2), show.state.combat.reward], [['perfect', 'perfect'], 0]);
});

test('Knight, Duelist: good parries in a row make what they earn hit harder, until the hero is hurt', () => {
  const target = tank(0, 2);
  const fight = parriedInTime(knight('three_stabs'), [target]);
  const { damage } = moveOf(fight, 'perfect');
  const { pct, most } = fight.kit.style.reward.streak;
  const parryAgain = () => {
    fight.pass(fight.kit.abilities.interrupt.cooldown);
    assert.equal(fight.use('interrupt'), 'used');
    fight.combat.hurt('hero', 10, { attacker: target });
  };
  const rewardHits = () => {
    const before = lost(target);
    press(fight, target);
    return lost(target) - before;
  };
  assert.equal(rewardHits(), damage, 'the first is worth what it says');
  parryAgain();
  fight.combat.hurt('hero', 10, { attacker: target });
  about(rewardHits(), damage * (1 + pct), 'two blows on one raised sword count once');
  for (let parried = 0; parried < most + 2; parried += 1) parryAgain();
  about(rewardHits(), damage * (1 + pct * most));
  fight.combat.pickUse('shieldSlam');
  parryAgain();
  about(rewardHits(), fight.kit.loaned.shieldSlam.damage * (1 + pct * most));

  // Once the sword is down, the first blow that luck does not turn aside ends it.
  fight.pass(fight.kit.abilities.interrupt.seconds + 0.05);
  while (fight.count('hero-hit') === 0) fight.combat.hurt('hero', 1, { attacker: target });
  assert.equal(fight.combat.streakTimes(), 1);
  assert.equal(arena(knight('thick_plates'), []).combat.streakTimes(), 1, 'nobody else has one');
});

test('Knight, Duelist: or a Spell Breaker, for whoever casts', () => {
  const caster = tank(0, 7, { pendingEnemyAttack: casting() });
  const near2 = tank(0, 2);
  const fight = parriedInTime(knight('three_stabs'), [near2, caster]);
  fight.combat.pickUse('spellBreaker');
  const { id, range } = fight.combat.abilityFor('attack');
  assert.ok(id === 'spellBreaker' && range >= 7);
  assert.equal(fight.combat.canBreak(), true);
  assert.equal(fight.combat.meantTarget('attack', near2), caster, 'whoever else was meant');
  press(fight, caster);
  assert.equal(caster.pendingEnemyAttack, null);
  assert.equal(fight.count('interrupted'), 1);
  assert.ok(caster.stunTimer > 0);
  for (const use of PARRY_USES) {
    fight.combat.pickUse(use);
    assert.equal(nextMove(fight), 'stab', 'the other two are gone as well');
  }
});

test('Knight, Duelist: or a Shield Slam, which breaks a shield and no spell', () => {
  const target = tank(0, 2, { pendingEnemyAttack: casting(), shield: 500 });
  const fight = parriedInTime(knight('three_stabs'), [target]);
  fight.combat.pickUse('shieldSlam');
  press(fight, target);
  assert.deepEqual(movesOf(fight).slice(-1), ['shieldSlam']);
  assert.equal(target.shield, 0);
  assert.ok(target.stunTimer > 0);
  assert.equal(fight.count('interrupted'), 0);
  assert.deepEqual([fight.state.combat.reward, fight.state.combat.step], [0, 0]);
});

test('Knight, Duelist: without a good parry or a spell, or too late, key 1 is an ordinary blow', () => {
  const target = tank(0, 2);
  const picking = (fight, use) => {
    fight.combat.pickUse(use);
    return nextMove(fight);
  };
  const poor = arena(knight('three_stabs'), [target]);
  assert.deepEqual(PARRY_USES.map((use) => picking(poor, use)), ['stab', 'stab', 'stab']);

  const fight = parriedInTime(knight('three_stabs'), [target]);
  assert.equal(picking(fight, 'spellBreaker'), 'stab', 'nobody casts');
  press(fight, target);
  assert.ok(fight.state.combat.reward > 0, 'and the reward stays');
  const { seconds } = fight.kit.style.reward;
  assert.equal(seconds, 8);
  fight.pass(seconds / 2);
  fight.use('interrupt');
  fight.combat.hurt('hero', 10, { attacker: target });
  assert.equal(fight.state.combat.reward, seconds, 'another good parry only starts the time again');
  fight.pass(seconds - 0.1);
  assert.equal(picking(fight, 'shieldSlam'), 'shieldSlam');
  fight.pass(0.2);
  assert.equal(nextMove(fight), 'stab', 'and the chain has started over');
});

test('Knight, Duelist: spells can be parried, and only what a boss marks gets half through', () => {
  const boss = tank(0, 2, { boss: true });
  const spell = { isMark: true, isSpell: true };
  const after = (info) => {
    const fight = arena(knight('three_stabs'), [boss]);
    fight.use('interrupt');
    fight.combat.hurt('hero', 20, info);
    assert.ok(fight.state.combat.reward > 0, 'a good parry either way');
    return fight.state.playerMaxHp - fight.state.playerHp;
  };
  const { bossSpellPct } = arena(knight('three_stabs'), []).kit.abilities.interrupt;
  assert.equal(after({ ...spell, attacker: tank(0, 6) }), 0);
  assert.equal(after({ attacker: boss }), 0, 'an ordinary swing of a boss');
  assert.equal(after({ ...spell, attacker: boss, isBossTelegraph: true }), 20 * bossSpellPct);

  // Parried while nothing could hurt the hero anyway, it does not soften the next blow.
  const safe = arena(knight('three_stabs'), [boss]);
  safe.use('interrupt');
  safe.state.combat.safe = 0.1;
  safe.combat.hurt('hero', 20, { ...spell, attacker: boss, isBossTelegraph: true });
  assert.equal(safe.state.playerHp, safe.state.playerMaxHp);
  safe.pass(1);
  while (safe.count('hero-hit') === 0) safe.combat.hurt('hero', 20, { attacker: boss });
  assert.equal(safe.state.playerMaxHp - safe.state.playerHp, 20);
});

test('Knight, Duelist: a Perfect Blow stops neither a spell nor a swing', () => {
  for (const attack of [casting(), { kind: 'melee', remaining: 5, victim: 'hero' }]) {
    const target = tank(0, 2, { pendingEnemyAttack: attack });
    const fight = arena(knight('parry'), [target]);
    for (let round = 0; round < 5; round += 1) swing(fight, target, 3);
    assert.equal(target.pendingEnemyAttack, attack);
  }
});

test('Knight: Riposte makes what a parry earns better, and the Shield Bash of the other two', () => {
  for (const use of PARRY_USES) {
    const target = tank(0, 2, { pendingEnemyAttack: casting() });
    const fight = parriedInTime(upTo('knight', 'riposte.second_breath'), [target]);
    const { times, healPct } = fight.kit.passives.answer;
    fight.state.playerHp = 40;
    fight.combat.pickUse(use);
    const before = lost(target);
    press(fight, target);
    about(lost(target) - before, fight.kit.loaned[use].damage * times, use);
    assert.equal(fight.state.playerHp, 40 + Math.round(fight.state.playerMaxHp * healPct), use);
  }

  for (const style of ['thick_plates', 'blinding']) {
    const other = tank(0, 2, { pendingEnemyAttack: casting() });
    const bash = arena(besides('knight', style, 'riposte'), [other], { playerHp: 40 });
    assert.deepEqual([bash.kit.abilities.interrupt.name, bash.kit.loaned.shieldSlam], ['Shield Bash', undefined]);
    bash.use('interrupt', other);
    about(lost(other), bash.kit.abilities.interrupt.damage * bash.kit.passives.answer.times);
    assert.ok(bash.state.playerHp > 40);
    assert.equal(other.pendingEnemyAttack, null);
  }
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
    near(1e5 - enemy.hp, moveOf(fight, 'perfect')[who === 'boss' ? 'wardenDamage' : 'damage'] * times, who);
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
  for (const [style, next] of [['three_stabs', 'slash'], ['thick_plates', 'bash2'], ['blinding', 'swing2']]) {
    const moment = arena(besides('knight', style, 'perfect_moment'), [target]);
    swing(moment, target, 1);
    assert.equal(moment.use('skill1'), 'used');
    swing(moment, target, 3);
    assert.deepEqual(movesOf(moment).slice(-3), ['perfect', 'perfect', 'perfect']);
    moment.pass(moment.kit.abilities.skill1.seconds);
    assert.equal(moment.combat.abilityFor('attack').id, next);
  }
  const better = arena(upTo('knight', 'perfect_moment.more_than_perfect'), [target]);
  better.use('skill1');
  about(press(better, target), better.kit.loaned.perfect.damage * (1 + better.kit.abilities.skill1.harderPct));
});

// A blow of an enemy, as strong as it is before anything weakens it.
const strike = (fight, attacker, amount, info = {}) => fight.combat.hurt('hero', amount, { attacker, ...info });
// Key 1 up to this move of the chain.
function use(fight, target, move) {
  fight.state.combat.step = fight.kit.chain.findIndex(({ id }) => id === move);
  // A Bastion slams once the shield is full.
  if (move === 'slam') fight.state.combat.force = 1;
  return press(fight, target);
}

// A Bastion with this much Counterforce in the shield.
function bastion(choice, enemies, force = 0, fields = {}) {
  const fight = arena(choice, enemies, fields);
  fight.state.combat.force = force;
  return fight;
}

test('Knight, Bastion: the shield fills by itself in a fight, and faster in a crowd', () => {
  const after = (seconds, enemies, choice = knight('thick_plates')) => {
    const fight = bastion(choice, enemies);
    fight.pass(seconds);
    return { fight, force: fight.state.combat.force };
  };
  const { fills, crowd, most, radius } = arena(knight('thick_plates'), []).kit.style.shield;
  const awake = true;
  const far = () => tank(0, radius + 5, { awake });
  const crowdOf = (count) => Array.from({ length: count }, (_, index) => tank(index * 0.3, 2, { awake }));
  const closeTo = (value, wanted) => assert.ok(Math.abs(value - wanted) < 1e-6, `${value} instead of ${wanted}`);
  closeTo(after(2, [far()]).force, 2 * fills);
  closeTo(after(2, crowdOf(1)).force, 2 * (fills + crowd));
  closeTo(after(1, crowdOf(most + 3)).force, fills + crowd * most);
  assert.equal(after(2, []).force, 0, 'nobody to fight');
  assert.equal(after(2, [tank(0, 2, { awake: false })]).force, 0, 'nobody has seen the hero');

  const { fight, force } = after(1, crowdOf(1));
  fight.combat.hurt('hero', 20, { attacker: tank(0, 2) });
  assert.equal(fight.state.combat.force, force, 'never from a blow');
  fight.pass(60);
  assert.deepEqual([fight.state.combat.force, fight.count('shield-full')], [1, 1]);

  const faster = knight(...three('coiled_spring', 'tight_spring'));
  const { shield } = arena(faster, []).kit.style;
  assert.ok(shield.crowd > crowd);
  closeTo(after(1, crowdOf(2), faster).force, (shield.fills + 2 * shield.crowd) * (1 + shield.faster));
});

test('Knight, Bastion: bashes until the shield is full, and then one slam with all of it', () => {
  const [target, side, far] = [tank(0, 2), tank(-2, -2), tank(0, 9)];
  const fight = bastion(knight('thick_plates'), [target, side, far]);
  const next = () => fight.combat.abilityFor('attack').id;
  const moves = [];
  for (let press = 0; press < 4; press += 1) {
    moves.push(next());
    fight.state.combat.force = 0;
    fight.use('attack', target);
    fight.pass(0.7);
  }
  assert.deepEqual(moves, ['bash1', 'bash2', 'bash1', 'bash2']);
  fight.state.combat.force = 1;
  assert.equal(next(), 'slam');
  const { damage } = moveOf(fight, 'slam');
  const before = [target, side, far].map(lost);
  fight.combat.begin('attack');
  fight.combat.release('attack', target);
  assert.deepEqual([target, side, far].map((enemy, index) => lost(enemy) - before[index]), [Math.round(damage), Math.round(damage), 0]);
  assert.equal(fight.state.combat.force, 0);
  assert.equal(next(), 'bash1');

  // Nobody is near, so nothing is wasted.
  const alone = bastion(knight('thick_plates'), [far], 1);
  alone.combat.release('attack', far);
  assert.equal(alone.state.combat.force, 1);

  const springy = bastion(knight(...three('coiled_spring', 'springs_back')), [target], 1);
  springy.combat.begin('attack');
  springy.combat.release('attack', target);
  assert.equal(springy.state.combat.force, springy.kit.style.shield.keeps);
});

test('Knight, Bastion: Counterforce weakens blows, slows whoever is close, and echoes each bash', () => {
  const taken = (force, choice = knight('coiled_spring')) => {
    const fight = bastion(choice, [], force, { playerHp: 90 });
    fight.combat.hurt('hero', 50);
    return 90 - fight.state.playerHp;
  };
  const { armorPct, slowPct, echoPct, radius } = arena(knight('coiled_spring'), []).kit.style.shield;
  near(taken(1), 50 * (1 - armorPct));
  near(taken(0.5), 50 * (1 - armorPct / 2));
  const plated = knight('thick_plates');
  near(taken(1, plated), 50 * (1 - armorPct) * (1 - arena(plated, []).kit.passives.thickPlates.pct));

  const [target, distant] = [tank(0, 2), tank(0, radius + 1)];
  const fight = bastion(knight('coiled_spring'), [target, distant], 1);
  assert.deepEqual([fight.combat.paceOf(target), fight.combat.paceOf(distant)], [1 - slowPct, 1]);
  fight.state.combat.force = 0.5;
  assert.equal(fight.combat.paceOf(target), 1 - slowPct / 2);
  use(fight, target, 'bash1');
  const first = lost(target);
  fight.state.combat.force = 0.5;
  fight.pass(0.3);
  near(lost(target) - first, moveOf(fight, 'bash1').damage * echoPct * 0.5);
  assert.equal(fight.count('echo-blow'), 1, 'and an echo has none of its own');
});

test('Knight, Bastion: thicker plates and heavier hands', () => {
  const big = arena(knight(...three('thick_plates', 'big_and_strong')), []);
  about(big.state.playerMaxHp, arena(knight(), []).state.playerMaxHp * (1 + big.kit.passives.maxHpPct));

  const [target, beside] = [tank(0, 2), tank(1.5, 2)];
  const heavy = bastion(knight(...three('heavy_hands', 'wide_swing')), [target, beside]);
  const { damage } = moveOf(heavy, 'bash1');
  const { pct } = heavy.kit.style.heavy;
  about(use(heavy, target, 'bash1'), damage);
  assert.ok(lost(beside) > 0, 'everyone in front');
  heavy.state.combat.force = 0.5;
  about(use(heavy, target, 'bash1'), damage * (1 + pct * 0.5));
});

test('Knight, Bastion: the shield is up in front, and whoever is slammed gets angry', () => {
  const [ahead, behind, side] = [tank(0, 2), tank(0, -2), tank(2, 0)];
  const taken = (entry, attacker) => {
    const fight = arena(upTo('knight', entry), [ahead, behind, side], { playerHp: 1000 });
    fight.hero.turn = 0;
    strike(fight, attacker, 100);
    return 1000 - fight.state.playerHp;
  };
  const { pct } = arena(upTo('knight', 'shield_up'), []).kit.passives.shieldUp;
  about(taken('shield_up', ahead), taken('shield_up', behind) * (1 - pct));
  assert.equal(taken('shield_up', side), taken('shield_up', behind));
  assert.ok(taken('shield_up.wrap_around', side) < taken('shield_up.wrap_around', behind), 'the sides, too');

  const fight = arena(upTo('knight', 'taunt'), [ahead, tank(0, 12)], { playerHp: 1000 });
  const { weakPct, seconds, counts } = fight.kit.style.taunt;
  const { fills, crowd, faster = 0 } = fight.kit.style.shield;
  strike(fight, ahead, 100);
  const calm = 1000 - fight.state.playerHp;
  use(fight, ahead, 'slam');
  ahead.awake = true;
  fight.state.playerHp = 1000;
  strike(fight, ahead, 100);
  about(1000 - fight.state.playerHp, calm * (1 - weakPct));
  fight.state.combat.force = 0;
  fight.pass(1);
  assert.ok(Math.abs(fight.state.combat.force - (fills + crowd * counts) * (1 + faster)) < 1e-6, 'and counts for several');
  fight.pass(seconds);
  Object.assign(fight.state, { playerHp: 1000 });
  fight.state.combat.force = 0;
  strike(fight, ahead, 100);
  assert.equal(1000 - fight.state.playerHp, calm, 'until it calms down');
});

test('Knight, Bastion: a giant of iron that nothing hurts, and that does nothing but slam', () => {
  const [close, side] = [tank(0, 2), tank(4, -2)];
  for (const style of ['thick_plates', 'three_stabs', 'blinding']) {
    const giant = arena(besides('knight', style, 'iron_giant'), [close, side]);
    giant.state.combat.force = 0.6;
    side.hp = side.maxHp;
    const step = giant.combat.abilityFor('attack').id;
    assert.equal(giant.use('skill2'), 'used');
    assert.ok(giant.combat.size() > 1.3);
    strike(giant, close, 30);
    assert.equal(giant.state.playerHp, giant.state.playerMaxHp);
    const { crash, seconds, slams } = giant.kit.abilities.skill2;
    giant.pass(1);
    for (let press = 1; press <= 2; press += 1) {
      assert.equal(giant.combat.abilityFor('attack').id, 'giantSlam', style);
      giant.combat.begin('attack');
      giant.combat.release('attack', close);
      // A Paladin hits harder with every bit of light.
      if (style === 'blinding') assert.ok(lost(side) >= slams.damage * press);
      else near(lost(side), slams.damage * press, style);
      giant.pass(0.8);
    }
    assert.ok(giant.state.combat.force >= (giant.kit.style.shield ? 0.6 : 0), 'the shield keeps what it has');
    const before = lost(side);
    giant.pass(seconds - 2.5);
    if (style === 'blinding') assert.ok(lost(side) - before >= crash.damage);
    else near(lost(side) - before, crash.damage, style);
    assert.equal(giant.combat.size(), 1);
    if (!giant.kit.style.shield) assert.equal(giant.combat.abilityFor('attack').id, step, 'and goes on where it was');
    strike(giant, close, 10);
    assert.ok(giant.state.playerHp < giant.state.playerMaxHp, 'and then it is over');
  }
});

test('Knight, Bastion: soldiers come when it gets bad, once in a while', () => {
  const attacker = tank(0, 2);
  const fight = arena(upTo('knight', 'reinforcement.two_soldiers'), [attacker]);
  const { below, count, seconds, wait } = fight.kit.passives.reinforcement;
  assert.equal(fight.state.companions.length, 0, 'nobody from the start');
  fight.state.playerHp = Math.ceil(fight.state.playerMaxHp * below) + 1;
  strike(fight, attacker, 10);
  assert.deepEqual([fight.state.companions.length, count], [2, 2]);
  assert.ok(!fight.combat.victimsFor(attacker).includes('hero'), 'whoever is near goes for them');
  fight.pass(seconds + 0.1);
  assert.equal(fight.state.companions.length, 0);
  strike(fight, attacker, 10);
  assert.equal(fight.state.companions.length, 0, 'not again so soon');
  fight.pass(wait - seconds);
  strike(fight, attacker, 10);
  assert.equal(fight.state.companions.length, 2);
});

test('Knight, Bastion: every enemy in the room turns to the soldiers, and away from the hero', () => {
  // As far apart as two can stand in any room.
  const across = Math.max(...WORLD_DATA.map.rooms.map(({ minX, maxX, minZ, maxZ }) => Math.hypot(maxX - minX, maxZ - minZ)));
  const [close, far, boss] = [tank(0, 2), tank(0, across), tank(-6, 6, { boss: true })];
  for (const [version, count] of [['two_soldiers', 2], ['stands_longer', 1]]) {
    const fight = arena(upTo('knight', `reinforcement.${version}`), [close, far, boss]);
    const { below, seconds } = fight.kit.passives.reinforcement;
    fight.state.playerHp = Math.ceil(fight.state.playerMaxHp * below) + 1;
    strike(fight, close, 10);
    const everyone = () => [close, far, boss].map((enemy) => fight.combat.victimsFor(enemy));
    for (const victims of everyone()) assert.deepEqual(victims, fight.state.companions);
    fight.pass(2);
    const soldiers = fight.state.companions;
    assert.equal(soldiers.length, count);
    for (const { x, z } of soldiers) assert.ok(z > close.z, `stands behind the enemy, not at ${x}, ${z}`);
    if (count === 2) assert.ok(Math.hypot(soldiers[0].x - soldiers[1].x, soldiers[0].z - soldiers[1].z) > 0.5, 'side by side');
    fight.pass(seconds - 1.9);
    for (const victims of everyone()) assert.deepEqual(victims, ['hero'], 'until they go');
  }
});

test('Knight, Bastion: blows come back, and the slam hits bosses hardest', () => {
  const [attacker, other] = [tank(0, 2), tank(0, -3)];
  const mirror = arena(upTo('knight', 'reflection.full_shield'), [attacker, other], { playerHp: 90 });
  const { pct } = mirror.kit.style.reflection;
  strike(mirror, attacker, 10);
  assert.deepEqual([lost(attacker), lost(other)], [Math.round(10 * pct), 0]);
  strike(mirror, attacker, 10, { isMark: true });
  assert.equal(lost(attacker), Math.round(10 * pct), 'a mark on the floor is no blow');
  mirror.state.combat.force = mirror.kit.style.reflection.from;
  strike(mirror, attacker, 10);
  assert.equal(lost(other), Math.round(10 * pct), 'from half full on, everyone near');

  const slammed = (entry, fields) => {
    const enemy = tank(0, 2, fields);
    const fight = arena(upTo('knight', entry), [enemy]);
    return { hit: use(fight, enemy, 'slam'), blow: moveOf(fight, 'slam'), pct: fight.kit.style.willOfIron.pct };
  };
  const boss = slammed('will_of_iron', { boss: true });
  about(boss.hit, boss.blow.wardenDamage * (1 + boss.pct));
  const champion = slammed('will_of_iron', { champion: true });
  about(champion.hit, champion.blow.damage);
  const wanted = slammed('will_of_iron.no_champions', { champion: true });
  about(wanted.hit, wanted.blow.damage * (1 + wanted.pct));
});

// A Paladin with this much of their light.
function paladin(choice, enemies, light = 1, fields = {}) {
  const fight = arena(choice, enemies, fields);
  Object.assign(fight.state.combat, { light, glow: fight.kit.style.light.holds });
  return fight;
}
const lightOf = (fight) => fight.state.combat.light;

test('Knight, Paladin: hits feed the light, blows take some of it, and it goes out', () => {
  const [target, beside] = [tank(0, 3), tank(1, 3)];
  const fight = arena(knight('blinding'), [target, beside], { playerHp: 90 });
  const { feeds, loses, holds, harderPct, exposedPct } = fight.kit.style.light;
  strike(fight, target, 20);
  near(90 - fight.state.playerHp, 20 * (1 + exposedPct), 'badly exposed from the start');
  const bare = use(fight, target, 'swing1');
  about(bare, moveOf(fight, 'swing1').damage);
  about(lightOf(fight), 2 * feeds, 'both of them feed it');
  about(use(fight, target, 'swing1'), bare * (1 + harderPct * 2 * feeds));
  fight.state.playerHp = 90;
  strike(fight, target, 20);
  near(90 - fight.state.playerHp, 20);
  about(lightOf(fight), 4 * feeds - loses);

  for (let swings = 0; swings < 12; swings += 1) use(fight, target, 'swing2');
  assert.deepEqual([lightOf(fight), fight.count('light-full')], [1, 1]);
  about(use(fight, target, 'swing1'), bare * (1 + harderPct));
  fight.pass(holds - 0.2);
  assert.equal(lightOf(fight), 1, 'it stays for a while');
  fight.pass(4);
  assert.deepEqual([lightOf(fight), fight.count('light-out')], [0, 1]);

  // The pillar gives some of it back as health.
  fight.state.playerHp = 50;
  const dealt = use(fight, target, 'pillar') * 2;
  near(fight.state.playerHp, 50 + dealt * moveOf(fight, 'pillar').mendPct);
});

test('Knight, Paladin: a wide pillar, blind enemies, and light from the start', () => {
  const [target, close] = [tank(0, 3), tank(2.6, 3)];
  const reaches = (choice) => {
    const fight = arena(choice, [target, close]);
    close.hp = close.maxHp;
    use(fight, target, 'pillar');
    return [lost(close) > 0, lightOf(fight)];
  };
  assert.equal(reaches(knight('blinding'))[0], false);
  assert.equal(reaches(knight('wide_pillar'))[0], true);
  const { kit } = arena(knight(...three('wide_pillar', 'hungry_pillar')), []);
  about(reaches(knight(...three('wide_pillar', 'hungry_pillar')))[1], 2 * kit.chain.at(-1).feeds);
  about(reaches(knight('wide_pillar'))[1], 2 * arena(knight('wide_pillar'), []).kit.chain.at(-1).feeds);

  const misses = (light, choice = knight('blinding')) => {
    const fight = paladin(choice, [target]);
    for (let blow = 0; blow < 100; blow += 1) {
      fight.state.playerHp = fight.state.playerMaxHp;
      fight.state.combat.light = light;
      strike(fight, target, 1);
    }
    return fight.count('blinded') / 100;
  };
  about(misses(1), arena(knight('blinding'), []).kit.style.bright.chance);
  assert.equal(misses(0.8), 0, 'only when it is full');
  assert.ok(misses(0.8, knight(...three('blinding', 'gift_of_light'))) > 0.3);

  const waiting = tank(0, 3);
  const early = arena(knight('first_light'), [waiting]);
  early.pass(1);
  assert.equal(lightOf(early), 0, 'nobody to fight');
  waiting.awake = true;
  early.pass(0.1);
  assert.equal(lightOf(early), early.kit.style.firstLight.start);
  early.pass(12);
  assert.equal(lightOf(early), 0, 'once in a fight');
  const quick = paladin(knight(...three('first_light', 'new_morning')), [waiting], 0.1);
  use(quick, waiting, 'swing1');
  about(lightOf(quick), 0.1 + quick.kit.style.light.feeds * quick.kit.style.firstLight.lowTimes);
});

test('Knight, Paladin: marks that the pillar sets off, and more of them on a boss', () => {
  const [target, close] = [tank(0, 3), tank(3.9, 3)];
  const fight = arena(upTo('knight', 'judgement.shared_guilt'), [target, close]);
  const { damage, most, splash } = fight.kit.style.judgement;
  for (let hits = 0; hits < 3; hits += 1) {
    fight.state.combat.light = 0;
    use(fight, target, 'swing1');
  }
  assert.equal(target.guilt, 3);
  fight.state.combat.light = 0;
  close.hp = close.maxHp;
  close.guilt = 0;
  const hit = use(fight, target, 'pillar');
  // The pillar feeds the light before the marks go off.
  const lit = 1 + lightOf(fight) * fight.kit.style.light.harderPct;
  near(hit, moveOf(fight, 'pillar').damage + 3 * damage * lit);
  assert.equal(target.guilt, 0);
  near(lost(close), 3 * damage * splash.pct * lit);
  for (let hits = 0; hits < most + 3; hits += 1) use(fight, target, 'swing1');
  assert.equal(target.guilt, most);

  const boss = tank(0, 3, { boss: true });
  const verdict = arena(upTo('knight', 'verdict.double_guilt'), [boss]);
  use(verdict, boss, 'swing1');
  assert.equal(boss.guilt, 2);
  verdict.state.combat.light = 0;
  const { bossPct, wardenDamage } = verdict.kit.style.judgement;
  about(use(verdict, boss, 'pillar'), moveOf(verdict, 'pillar').wardenDamage + 2 * wardenDamage * (1 + bossPct) * (1 + lightOf(verdict) * verdict.kit.style.light.harderPct));
});

test('Knight, Paladin: holy ground burns and feeds, and radiance goes beyond full', () => {
  const [target, far] = [tank(0, 3), tank(0, 9)];
  const fight = arena(upTo('knight', 'consecrate'), [target, far]);
  fight.state.combat.isFighting = true;
  use(fight, target, 'pillar');
  use(fight, target, 'pillar');
  assert.equal(fight.state.combat.zones.length, 1, 'one patch, not two');
  const [before, light] = [lost(target), lightOf(fight)];
  const { every, feeds, seconds } = moveOf(fight, 'pillar').holy;
  fight.pass(seconds + 0.1);
  assert.ok(lost(target) > before);
  assert.equal(lost(far), 0);
  about(lightOf(fight), light + feeds * (seconds / every));
  assert.equal(fight.state.combat.zones.length, 0);

  const bright = arena(upTo('knight', 'radiance.blazing'), [target]);
  for (let hits = 0; hits < 30; hits += 1) use(bright, target, 'swing1');
  const { most } = bright.kit.style.radiance;
  assert.equal(lightOf(bright), most);
  about(use(bright, target, 'swing1'), moveOf(bright, 'swing1').damage * (1 + most * bright.kit.style.light.harderPct));
  assert.ok(bright.kit.style.light.holds < arena(knight('blinding'), []).kit.style.light.holds, 'and does not wait as long');
});

test('Knight, Paladin: a hammer there and back, and a dome that burns and heals', () => {
  const [close, far, aside] = [tank(0, 3), tank(0, 10), tank(6, 3)];
  const fight = arena(upTo('knight', 'hammer_of_light.bringer_of_light'), [close, far, aside]);
  // The fight has been going on, so it brings no light by itself.
  close.awake = true;
  fight.state.combat.isFighting = true;
  const harder = () => 1 + lightOf(fight) * fight.kit.style.light.harderPct;
  fight.state.combat.step = 3;
  fight.use('attack', close);
  fight.pass(0.2);
  const { damage, feeds } = moveOf(fight, 'hammer');
  assert.deepEqual([lost(close), lost(far)], [Math.round(damage), 0], 'on its way');
  about(lightOf(fight), feeds);
  about(harder(), 1 + feeds * fight.kit.style.light.harderPct);
  fight.pass(1.2);
  assert.ok(lost(close) >= 2 * damage && lost(far) >= 2 * damage);
  assert.equal(lost(aside), 0);
  about(lightOf(fight), 4 * feeds);

  // Some of every hit comes back as health, and no fraction of a point is lost.
  const hurt = arena(upTo('knight', 'hammer_of_light'), [close, far], { playerHp: 50 });
  hurt.state.combat.step = 3;
  const before = lost(close) + lost(far);
  hurt.use('attack', close);
  hurt.pass(1.4);
  const dealt = lost(close) + lost(far) - before;
  const back = hurt.state.playerHp - 50;
  assert.ok(back > 0 && Math.abs(back - dealt * moveOf(hurt, 'hammer').mendPct) < 1, `${back} of ${dealt}`);

  const foes = [tank(0, 3), tank(0, 9)];
  const dome = arena(upTo('knight', 'sanctuary.house_of_healing'), foes, { playerHp: 60 });
  foes[0].awake = true;
  dome.state.combat.isFighting = true;
  assert.equal(dome.use('skill3'), 'used');
  strike(dome, foes[1], 5);
  assert.ok(dome.state.playerHp < 60, 'blows still get in');
  const { seconds, every, damage: burn } = dome.kit.abilities.skill3;
  dome.pass(seconds + 0.1);
  assert.ok(Math.abs(lost(foes[0]) / burn - seconds / every) <= 1, 'all the time');
  assert.equal(lost(foes[1]), 0);
  assert.ok(dome.state.playerHp > 60);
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
  assert.equal(chain('heavy_cuts'), 'Cut, Cut, Bloodfeast');
  assert.equal(chain('iron_arm'), 'Throw, Throw, Recall');
  assert.equal(chain('rock_hard'), 'Bash, Bash, Jump');
  assert.equal(chain('heavy_cuts', 'iron_arm'), 'Cut, Cut, Bloodfeast', 'whoever was first, when they are even');
  assert.equal(chain('heavy_cuts', 'iron_arm', 'skull_splitter'), 'Throw, Throw, Recall');

  const fight = arena(berserker('heavy_cuts'), [target]);
  const next = () => fight.combat.abilityFor('attack').id;
  swing(fight, target, 2);
  assert.equal(next(), 'bloodfeast');
  fight.pass(CHAIN_SECONDS - 0.5);
  assert.equal(next(), 'bloodfeast', 'it waits for a while');
  fight.pass(1);
  assert.equal(next(), 'cut1', 'and then starts over');
  swing(fight, target, 4);
  assert.deepEqual(movesOf(fight), ['cut1', 'cut2', 'cut1', 'cut2', 'bloodfeast', 'cut1']);
  // Points that go elsewhere do not leave the hero in the middle of nothing.
  swing(fight, target, 1);
  fight.learn('rock_hard');
  assert.ok(fight.kit.chain.includes(fight.combat.abilityFor('attack')));
});

test('Berserker: a skill of another style sleeps, unless it helps a button of its own', () => {
  const blood = [...three('heavy_cuts', 'butcher')];
  const { kit: asleep } = arena(berserker(...blood, 'iron_arm'), []);
  assert.equal(asleep.passives.axes, undefined);
  const { kit: awake } = arena(besides('berserker', 'heavy_cuts', 'axe_frenzy'), []);
  assert.ok(awake.passives.axes.damagePct > 0 && awake.abilities.skill2.kind === 'axeStorm');
  assert.equal(awake.style.name, 'Blood');
});

test('Berserker, Blood: cuts cost health, and Bloodfeast wins back most of it, and more for each kill', () => {
  const pack = [tank(0, 2), tank(1, 2), tank(0, -2)];
  const fight = arena(berserker('fed'), pack, { playerHp: 100 });
  swing(fight, pack[0], 2);
  const price = Math.round(fight.state.playerMaxHp * fight.kit.chain[0].costPct);
  assert.equal(fight.state.playerHp, 100 - price * 2);
  assert.deepEqual(pack.map((enemy) => lost(enemy) > 0), [true, true, false], 'everybody in front');
  const { feastPct, mealPct } = moveOf(fight, 'bloodfeast');
  swing(fight, pack[0], 1);
  near(fight.state.playerHp, 100 - price * 2 + price * 2 * feastPct);
  assert.ok(feastPct < 1, 'a little is lost each time');
  // Whoever it kills is worth some more. A cut that kills is not.
  const meal = (step) => {
    const weak = [foe(0, 2, { hp: 1 }), foe(1, 2, { hp: 1 })];
    const hungry = arena(berserker('fed'), [...weak, tank(0, 9)], { playerHp: 60 });
    hungry.state.combat.step = step;
    swing(hungry, weak[0], 1);
    return hungry.events.filter(({ type, source }) => type === 'hero-healed' && source === 'Bloodfeast').map(({ amount }) => amount);
  };
  assert.deepEqual(meal(2), [1, 1].map(() => Math.round(fight.state.playerMaxHp * mealPct)));
  assert.deepEqual(meal(0), []);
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
  const row = ['fed', 'fed', 'thick_blood'];
  const first = cut([...row, 'first_blood']);
  about(first.amount, plain * first.fight.kit.passives.firstCut.times);
  swing(first.fight, first.enemy, 1);
  // Each cut costs health, and so the next one is a little harder.
  const { rage } = first.fight.kit.style;
  const next = plain + moveOf(first.fight, 'cut1').damage * rage.pct * (moveOf(first.fight, 'cut1').costPct / rage.fullAt);
  near(lost(first.enemy) - first.amount, next, 'only the first time');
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
  const row = ['fed', 'fed', 'thick_blood'];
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

  const deep = [...three('fed', 'big_and_fat'), 'thick_blood', 'thick_blood', 'first_blood'];
  const hit = (share) => {
    const enemy = tank(0, 2);
    const fight = arena(berserker(...deep, 'boiling_blood'), [enemy]);
    fight.state.playerHp = Math.round(fight.state.playerMaxHp * share);
    swing(fight, enemy, 1);
    return { amount: lost(enemy), fight };
  };
  // The cut itself costs a little health before it lands.
  const { fight: calmFight } = hit(1);
  const { passives, style: { rage } } = calmFight.kit;
  assert.equal(passives.lowHealthFullAt, rage.fullAt, 'the skill and the way to fight grow together');
  const { damage, costPct } = moveOf(calmFight, 'cut1');
  const most = rage.pct + passives.lowHealthPowerPct;
  const { times } = passives.firstCut;
  const wanted = (share) => damage * times * (1 + most * Math.min(1, (1 - share + costPct) / rage.fullAt));
  for (const share of [1, 0.75, 0.5, 0.3, 0.1]) about(hit(share).amount, wanted(share), `with ${share} of their health`);
  assert.ok(hit(0.2).amount > hit(0.5).amount * 1.2, 'it goes on after half');
  const plain = (share) => {
    const enemy = tank(0, 2);
    const own = arena(berserker('fed'), [enemy]);
    own.state.playerHp = Math.round(own.state.playerMaxHp * share);
    swing(own, enemy, 1);
    return lost(enemy);
  };
  assert.ok(plain(0.2) > plain(1) * 1.4, 'without any skill, too');

  const attacker = tank(0, 2);
  const hot = arena(berserker(...deep, ...three('boiling_blood', 'scalding')), [attacker]);
  hot.combat.hurt('hero', 5, { attacker });
  hot.pass(9);
  near(lost(attacker), hot.kit.passives.scald.damage);
});

test('Berserker, Blood: madness cuts by itself, looks for the next one, and feeds on kills', () => {
  const near2 = tank(0, 2);
  const mad = arena(berserker('fed', 'fed', 'thick_blood', 'go_mad'), [near2]);
  mad.use('skill1', near2);
  const { count, damage, every } = mad.kit.abilities.skill1;
  assert.equal(mad.combat.blockReason('attack', near2), 'under-way', 'nothing else to do');
  mad.pass(count * every + 0.2);
  assert.equal(lost(near2), Math.round(damage) * count);
  assert.equal(mad.combat.blockReason('attack', near2), null);

  const far = tank(0, 7);
  const hunter = arena(berserker('fed', 'fed', 'thick_blood', 'go_mad'), [far]);
  hunter.use('skill1', far);
  hunter.pass(1);
  assert.ok(hunter.hero.z > 4 && lost(far) > 0, 'jumped at it');
  const last = foe(0, 2, { hp: 1 });
  const alone = arena(berserker('fed', 'fed', 'thick_blood', 'go_mad'), [last]);
  alone.use('skill1', last);
  alone.pass(3);
  assert.equal(alone.state.combat.mad, null, 'calms down when nobody is there');

  const open = ['fed', 'fed', 'heavy_cuts', 'heavy_cuts', 'thick_blood', 'go_mad', 'go_mad'];
  const target = tank(0, 2);
  const free = arena(berserker(...open, 'madness'), [target]);
  const { madness } = free.kit.loaned;
  assert.deepEqual(free.kit.chain.map(({ id }) => id), ['cut1', 'cut2', 'bloodfeast'], 'nobody presses a key for it');
  swing(free, target, 3 * (madness.feasts - 1));
  free.pass(2);
  assert.equal(free.count('mad-cut'), 0, 'not every time');
  swing(free, target, 3);
  const calmHp = free.state.playerHp;
  free.combat.hurt('hero', 50);
  assert.equal(calmHp - free.state.playerHp, Math.round(50 * (1 - madness.armorPct)), 'it takes less meanwhile');
  free.pass(3);
  assert.equal(free.count('mad-cut'), madness.count);
  assert.equal(free.count('lunge'), 0, 'nobody else to jump at');
  swing(free, target, 3);
  free.pass(2);
  assert.equal(free.count('mad-cut'), madness.count, 'and then it takes as many again');

  // From one to the next, and nobody who sleeps is woken up.
  const around = [tank(0, 2, { awake: true }), tank(4, 0, { awake: true }), tank(-4, 0, { awake: true }), tank(0, -5)];
  const wild = arena(berserker(...open, 'madness'), around);
  for (let round = 0; round < madness.feasts; round += 1) swing(wild, around[0], 3);
  wild.pass(3);
  assert.deepEqual(new Set(wild.events.filter(({ type }) => type === 'lunge').map(({ target: { id } }) => id)), new Set(around.slice(1, 3).map(({ id }) => id)));
  // The one it takes is not lost when nobody is left to go mad at.
  const end = foe(0, 2, { hp: 1 });
  const over = arena(berserker(...open, 'madness'), [end]);
  Object.assign(over.state.combat, { step: 2, feasts: madness.feasts - 1 });
  swing(over, end, 1);
  assert.deepEqual([over.state.combat.mad, over.state.combat.feasts], [null, madness.feasts]);

  const nextIsMad = { step: 2, feasts: madness.feasts - 1 };
  const safe = arena(berserker(...open, ...three('madness', 'blind_fury')), [target]);
  Object.assign(safe.state.combat, nextIsMad);
  swing(safe, target, 1);
  safe.pass(0.2);
  const before = safe.state.playerHp;
  safe.combat.hurt('hero', 50);
  assert.equal(safe.state.playerHp, before);

  const both = arena(berserker(...open, ...three('madness', 'blind_fury')), [target]);
  Object.assign(both.state.combat, nextIsMad);
  swing(both, target, 1);
  both.use('skill1', target);
  both.combat.hurt('hero', 50);
  assert.equal(both.state.playerHp, both.state.playerMaxHp, 'going mad as well takes nothing away');
  both.pass(both.kit.loaned.madness.count * both.kit.abilities.skill1.every + 0.1);
  both.combat.hurt('hero', 50);
  assert.ok(both.state.combat.mad && both.state.playerHp < both.state.playerMaxHp, 'and gives nothing either');

  const fury = arena(berserker(...open, 'go_mad.twenty'), [target]);
  fury.use('skill1', target);
  fury.pass(0.2);
  fury.combat.hurt('hero', 50);
  const { armorPct } = fury.kit.abilities.skill1;
  assert.equal(fury.state.playerMaxHp - fury.state.playerHp, Math.round(50 * (1 - armorPct)), 'whoever is out of control takes less');
  fury.pass(6);
  const calm = fury.state.playerHp;
  fury.combat.hurt('hero', 50);
  assert.ok(!fury.state.combat.mad && calm - fury.state.playerHp > 50 * (1 - armorPct), 'and everything again once it is over');

  const called = foe(0, 2, { hp: 1, calledBy: 'warden' });
  const hungry = arena(berserker('fed'), [called, tank(0, 9)]);
  swing(hungry, called, 1);
  assert.deepEqual([called.dead, hungry.count('fed')], [true, 0], 'whoever was called feeds nobody');

  const crowd = [foe(0, 2, { hp: 1 }), foe(1, 2, { hp: 1 }), tank(0, 2.2)];
  const lust = arena(berserker(...open, 'bloodlust'), crowd);
  lust.state.playerHp = 50;
  lust.use('skill1', crowd[0]);
  lust.pass(5);
  assert.equal(lust.count('mad-cut'), lust.kit.abilities.skill1.count + lust.kit.passives.bloodlust.cuts * 2);
  const fed = lust.events.filter(({ source }) => source === 'Bloodlust').map(({ amount }) => amount);
  assert.deepEqual(fed, [1, 1].map(() => Math.round(lust.state.playerMaxHp * lust.kit.passives.bloodlust.healPct)));
  const again = arena(berserker(...open, 'madness', ...three('bloodlust', 'insatiable')), [foe(0, 2, { hp: 1 }), target]);
  again.use('skill1', target);
  again.pass(0.2);
  assert.equal(again.state.combat.feasts, madness.feasts - 1, 'the next Bloodfeast goes to the head again');
  const fast = arena(berserker(...open, 'faster'), [target]);
  Object.assign(fast.state.combat, { tempo: 4, tempoTimer: 0.3 });
  fast.use('skill1', target);
  fast.pass(1);
  assert.equal(fast.state.combat.tempo, 4, 'whoever is mad does not slow down');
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

  const row = ['iron_arm', 'iron_arm', 'strong_catch'];
  const lying = (...entries) => {
    const fight = arena(berserker(...entries), [target]);
    swing(fight, target, 1);
    fight.pass(0.6);
    return fight.state.combat.axes.length;
  };
  assert.deepEqual([lying(...row), lying(...row, 'both_hands'), lying(...row, ...three('both_hands', 'three_at_once'))], [1, 2, 3]);

  const enemy = tank(0, 5);
  const grip = arena(berserker(...row), [enemy]);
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
  const open = ['iron_arm', 'iron_arm', 'skull_splitter', 'skull_splitter', 'strong_catch', 'quick_hands', 'quick_hands'];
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
  const { below, pct } = arena(berserker(...open, ...three('last_throw', 'executioner')), []).kit.chain.at(-1).execute;
  about(weak(1e6 * below - 1), weak(1e6) * (1 + pct), 'more for the weak');
});

test('Berserker, Thrower: a storm of axes that all come home', () => {
  const pack = [tank(0, 5), tank(3, 5), tank(-6, 0)];
  const fight = arena(upTo('berserker', 'axe_frenzy'), pack);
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
  // However far the last of them has to go, it comes home with the others.
  const wide = tank(0, 13);
  const late = arena(berserker(...upTo('berserker', 'axe_frenzy').learned, 'both_hands'), [wide]);
  late.use('skill2', wide);
  late.pass(late.kit.abilities.skill2.seconds + 2);
  assert.equal(late.state.combat.axes.length, 0);
  const long = arena(berserker(...upTo('berserker', 'axe_frenzy.no_end').learned, 'both_hands'), [target]);
  long.use('skill2', target);
  long.pass(long.kit.abilities.skill2.seconds + 0.3);
  assert.ok(long.state.combat.axes.length <= MOST_AXES);
});

test('Berserker, Earthshaker: the ground shakes harder for everyone a bash hits, and a jump spends it', () => {
  const pack = [tank(0, 2), tank(1, 2), tank(-1, 2)];
  const jump = (tremor) => {
    const enemy = tank(0, 2);
    const fight = arena(berserker('rock_hard'), [enemy, tank(0, 40)]);
    Object.assign(fight.state.combat, { tremor, step: 2 });
    swing(fight, enemy, 1);
    const { radius } = fight.events.find(({ type }) => type === 'jump-landed');
    return { fight, amount: lost(enemy), radius };
  };
  const fight = arena(berserker('rock_hard'), pack);
  swing(fight, pack[0], 1);
  assert.equal(fight.state.combat.tremor, 3);
  swing(fight, pack[0], 1);
  assert.equal(fight.state.combat.tremor, MOST_TREMOR, 'no more than that');
  swing(fight, pack[0], 1);
  assert.equal(fight.state.combat.tremor, 0);

  const [light, heavy] = [jump(0), jump(5)];
  const { perStep } = light.fight.kit.chain[2];
  near(heavy.amount, light.amount * (1 + perStep.pct * 5));
  near(heavy.radius * 100, (light.radius + perStep.radius * 5) * 100);

  const rock = arena(berserker('rock_hard'), []);
  rock.state.combat.tremor = 4;
  rock.combat.hurt('hero', 50);
  near(rock.state.playerMaxHp - rock.state.playerHp, 50 * (1 - rock.kit.style.rock.pct * 4));
  const attacker = tank(0, 2);
  const sharp = arena(berserker(...three('rock_hard', 'sharp_edges')), [attacker]);
  sharp.state.combat.tremor = 5;
  sharp.combat.hurt('hero', 5, { attacker });
  assert.ok(lost(attacker) > 0);
});

test('Berserker, Earthshaker: the Tremor fades step by step, and a jump leaves cracks that go off again', () => {
  const target = tank(0, 2);
  const fight = arena(berserker('rock_hard'), [target]);
  const { holds, fades } = fight.kit.style.tremor;
  swing(fight, target, 2);
  Object.assign(fight.state.combat, { tremor: 3, tremorFor: holds });
  fight.pass(holds - 0.2);
  assert.equal(fight.state.combat.tremor, 3);
  fight.pass(0.3);
  assert.equal(fight.state.combat.tremor, 2);
  fight.pass(fades * 2 + 0.1);
  assert.equal(fight.state.combat.tremor, 0);
  const ready = arena(berserker('rock_hard', 'rock_hard', 'skull_bash', 'head_start'), [tank(0, 2)]);
  ready.combat.kitChanged();
  ready.pass(holds * 3);
  assert.equal(ready.state.combat.tremor, ready.kit.style.start.tremor, 'a head start waits for the first jump');

  const [stays, leaves, comes] = [tank(0, 2), tank(1, 2), tank(0, 40)];
  const cracked = arena(berserker('rock_hard'), [stays, leaves, comes]);
  Object.assign(cracked.state.combat, { step: 2 });
  cracked.combat.begin('attack');
  cracked.combat.release('attack', stays);
  const { aftershock } = cracked.kit.chain.at(-1);
  const [jump, before] = [lost(stays), lost(leaves)];
  Object.assign(leaves, { z: 40 });
  Object.assign(comes, { z: 1 });
  cracked.pass(aftershock.every * aftershock.count + 0.2);
  assert.equal(cracked.count('aftershock'), aftershock.count);
  near(lost(stays) - jump, Math.round(jump * aftershock.pct) * aftershock.count);
  assert.equal(lost(leaves), before, 'whoever got away is safe');
  assert.ok(lost(comes) > 0, 'and whoever came too late is not');
});

test('Berserker, Earthshaker: a head start, a third bash, and skulls that ring', () => {
  const row = ['rock_hard', 'rock_hard', 'skull_bash'];
  const target = tank(0, 2);
  const ready = arena(berserker(...row, 'head_start'), [target]);
  ready.combat.kitChanged();
  assert.equal(ready.state.combat.tremor, ready.kit.style.start.tremor);
  assert.equal(ready.combat.abilityFor('attack').kind, 'jump', 'it opens the fight');
  swing(ready, target, 4);
  assert.deepEqual(movesOf(ready), ['jump', 'bash1', 'bash2', 'jump']);
  // Learning something or growing a level in the middle of it is no new start.
  ready.combat.kitChanged();
  assert.deepEqual([ready.state.combat.tremor, ready.state.combat.isFresh], [0, false]);
  target.awake = false;
  const bare = arena(berserker(...row, ...three('head_start', 'leftovers')), [target]);
  bare.combat.kitChanged();
  swing(bare, target, 1);
  assert.equal(bare.state.combat.tremor, bare.kit.style.keepsTremor);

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

// Throws a boulder at the first of them, and waits until the last one has come to rest.
function throwAt(learned, enemies, options) {
  const fight = arena({ heroId: 'berserker', learned }, enemies, {}, options);
  assert.equal(fight.use('skill3', enemies[0]), 'used');
  const waiting = enemies.every((enemy) => lost(enemy) === 0);
  fight.pass(2);
  return { fight, waiting, shattered: fight.events.filter(({ type }) => type === 'boulder-shattered') };
}

test('Berserker, Earthshaker: a boulder rolls over everyone in its way, fills the Tremor, and the jump comes next', () => {
  const row = [tank(0, 9), tank(0.5, 4), tank(6, 4)];
  const { learned } = upTo('berserker', 'boulder');
  const { fight, waiting } = throwAt(learned, row);
  const { skill3 } = fight.kit.abilities;
  assert.ok(waiting, 'it has to get there');
  assert.deepEqual(row.map((enemy) => lost(enemy)), [skill3.damage, skill3.damage, 0].map(Math.round));
  assert.equal(fight.count('boulder'), 1, 'one rock at the first level');
  assert.equal(fight.state.combat.tremor, 2 * skill3.tremor, 'a step for each of them');
  assert.equal(fight.combat.abilityFor('attack').kind, 'jump');

  const boss = tank(0, 6, { boss: true });
  const { combat } = throwAt(learned, [boss]).fight.state;
  assert.equal(combat.tremor, skill3.bossTremor);
  const crowd = Array.from({ length: 8 }, (_, index) => tank(0, 3 + index));
  assert.equal(throwAt(learned, crowd).fight.state.combat.tremor, MOST_TREMOR, 'and no more than there can be');

  const target = tank(0, 5);
  throwAt(upTo('berserker', 'boulder.fire_rock').learned, [target]);
  assert.ok(target.burnTimer > 0);
});

test('Berserker, Earthshaker: a boulder shatters at the wall or at the first boss, and hits whoever stands there again', () => {
  const { learned } = upTo('berserker', 'boulder');
  const room = {
    minX: -10, maxX: 10, minZ: -10, maxZ: 8,
  };
  const [last, first, beside] = [tank(0, 7), tank(0, 2), tank(2.5, 7.5)];
  const wall = throwAt(learned, [last, first, beside], { room });
  const { damage, wardenDamage, shatter, length } = wall.fight.kit.abilities.skill3;
  assert.equal(wall.shattered.length, 1);
  assert.ok(wall.shattered[0].z <= room.maxZ && wall.shattered[0].z > 7, 'not behind the wall');
  near(lost(last), damage * (1 + shatter.pct), 'rolled over, and there when it breaks');
  near(lost(first), damage);
  near(lost(beside), damage * shatter.pct, 'only the pieces');

  const [boss, behind, far] = [tank(0, 5, { boss: true }), tank(0, 7), tank(0, 11)];
  const stopped = throwAt(learned, [boss, behind, far]);
  near(stopped.shattered[0].z, 5);
  near(lost(boss), wardenDamage * (1 + shatter.pct));
  near(lost(behind), damage * shatter.pct, 'nobody behind a boss is rolled over');
  assert.equal(lost(far), 0);
  assert.equal(stopped.fight.state.combat.tremor, stopped.fight.kit.abilities.skill3.bossTremor, 'and the pieces fill no Tremor');

  const open = throwAt(learned, [tank(0, 5)]);
  near(open.shattered[0].z, length, 'without either it goes all the way');
});

test('Berserker, Earthshaker: a second boulder goes for somebody else, if there is anybody', () => {
  const second = [...upTo('berserker', 'boulder').learned, 'boulder'];
  const [one, other] = [tank(0, 6), tank(8, 0)];
  const both = throwAt(second, [one, other]);
  assert.equal(both.fight.count('boulder'), 2);
  const { damage } = both.fight.kit.abilities.skill3;
  assert.deepEqual([lost(one), lost(other)], [damage, damage].map(Math.round));
  const alone = tank(0, 6);
  const twice = throwAt(second, [alone]);
  assert.equal(twice.fight.count('boulder'), 2);
  near(lost(alone), damage * 2, 'or for the same one again');
});

test('Berserker: who has no Tremor can throw a boulder, too', () => {
  for (const way of ['heavy_cuts', 'iron_arm']) {
    const choice = besides('berserker', way, 'boulder');
    const target = tank(0, 5);
    const { fight } = throwAt(choice.learned, [target]);
    assert.notEqual(fight.kit.style.name, 'Earthshaker');
    assert.ok(lost(target) > 0);
    assert.deepEqual([fight.state.combat.tremor, fight.count('tremor')], [0, 0], way);
    assert.ok(fight.kit.chain.every(({ kind }) => kind !== 'jump'));
  }
});

test('Berserker, Earthshaker: every jump leaves stones, and the next bash smashes those near it', () => {
  const open = ['rock_hard', 'rock_hard', 'head_start'];
  const jumped = (entries, enemies, options) => {
    const fight = arena(berserker(...open, ...entries), enemies, {}, options);
    jump(fight, enemies[0]);
    return fight;
  };
  const jump = (fight, target) => {
    fight.state.combat.step = fight.kit.chain.findIndex(({ kind }) => kind === 'jump');
    swing(fight, target, 1);
  };
  const bash = (fight, target) => {
    fight.state.combat.step = 0;
    return press(fight, target);
  };
  const plain = tank(0, 2);
  const bare = jumped([], [plain]);
  assert.equal(bare.state.combat.stones.length, 0);
  const only = bash(bare, plain);

  // They stand around the landing, and go away by themselves.
  const gone = jumped(['rubble'], [tank(0, 2)]);
  const { rubble } = gone.kit.style;
  assert.equal(gone.state.combat.stones.length, rubble.stones);
  gone.pass(rubble.seconds - 0.2);
  assert.equal(gone.state.combat.stones.length, rubble.stones);
  gone.pass(0.3);
  assert.equal(gone.state.combat.stones.length, 0);

  // Whoever stands near more than one is hit by all of them, and a bash uses them up.
  const [target, away] = [tank(0, 2), tank(0, 20)];
  const fight = jumped(['rubble'], [target, away]);
  const close = fight.state.combat.stones.filter(({ x, z }) => Math.hypot(x - target.x, z - target.z) <= rubble.radius).length;
  assert.ok(close > 0);
  near(bash(fight, target), only + close * rubble.damage);
  assert.equal(lost(away), 0);
  assert.deepEqual([fight.state.combat.stones.length, fight.count('stones-smashed')], [0, 1]);
  near(bash(fight, target), only, 'the next bash finds none');
  assert.equal(fight.count('stones-smashed'), 1);

  // Out of reach they stay, and nobody takes them along to the next room.
  jump(fight, target);
  Object.assign(fight.hero, { x: rubble.reach * 3 });
  swing(fight, Object.assign(target, { x: rubble.reach * 3 + 1, z: 0 }), 1);
  assert.equal(fight.state.combat.stones.length, rubble.stones);
  fight.combat.leaveBehind();
  assert.equal(fight.state.combat.stones.length, 0);

  // The oldest make room, and no stone stands in a wall.
  const room = {
    minX: -1, maxX: 1, minZ: -1, maxZ: 3,
  };
  const many = jumped(['rubble'], [tank(0, 2)], { room });
  for (let count = 0; count < 5; count += 1) jump(many, many.combat.pickTarget('attack'));
  const { stones } = many.state.combat;
  assert.equal(stones.length, rubble.most);
  assert.deepEqual(stones.map(({ id }) => id), stones.map((_, index) => 6 * rubble.stones - rubble.most + 1 + index));
  assert.ok(stones.every(({ x, z }) => x >= room.minX && x <= room.maxX && z >= room.minZ && z <= room.maxZ));
});

test('Berserker, Earthshaker: rubble flies farther, or makes the ground shake', () => {
  const learned = (version) => ['rock_hard', 'rock_hard', 'skull_bash', ...three('rubble', version)];
  const after = (version) => {
    const fight = arena(berserker(...learned(version)), [tank(0, 2), tank(0, 5.5)]);
    fight.state.combat.step = fight.kit.chain.findIndex(({ kind }) => kind === 'jump');
    const target = fight.combat.pickTarget('attack');
    swing(fight, target, 1);
    const stones = fight.state.combat.stones.length;
    fight.state.combat.step = 0;
    swing(fight, target, 1);
    return { stones, tremor: fight.state.combat.tremor, rubble: fight.kit.style.rubble, bash: fight.kit.chain[0].tremor };
  };
  const [hail, solid] = [after('hail'), after('solid_ground')];
  assert.ok(hail.stones > solid.stones && hail.rubble.radius > solid.rubble.radius);
  assert.ok(hail.rubble.most <= MOST_STONES);
  assert.equal(hail.tremor, hail.bash);
  assert.equal(solid.tremor, Math.min(MOST_TREMOR, solid.bash + solid.stones * solid.rubble.tremor));
});

test('Berserker, Earthshaker: wider, heavier, and straight up again', () => {
  const open = ['rock_hard', 'rock_hard', 'skull_bash', 'skull_bash', 'head_start', 'third_bash', 'third_bash'];
  const land = (entries, tremor = 0) => {
    const enemies = [tank(0, 2), tank(0, 40)];
    const fight = arena(berserker(...open, ...entries), enemies);
    Object.assign(fight.state.combat, { tremor, step: fight.kit.chain.findIndex(({ kind }) => kind === 'jump') });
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
  assert.deepEqual(landings.map(({ tremor }) => tremor), [5, 5], 'with as much of it as the first');
  assert.equal(land(three('second_jump', 'third_jump')).fight.kit.chain.at(-1).id, 'jump3');
});

test('Berserker, Earthshaker: with Second Jump, every landing keeps some of each blow away for a moment', () => {
  const open = ['rock_hard', 'rock_hard', 'skull_bash', 'skull_bash', 'head_start', 'third_bash', 'third_bash'];
  const target = tank(0, 2);
  const lostAfter = ({ state, combat }, tremor = 0) => {
    state.combat.tremor = tremor;
    state.playerHp = state.playerMaxHp;
    combat.hurt('hero', 50);
    return state.playerMaxHp - state.playerHp;
  };
  const jump = (...entries) => {
    const fight = arena(berserker(...open, ...entries), [target]);
    fight.state.combat.step = fight.kit.chain.findIndex(({ kind }) => kind === 'jump');
    fight.combat.begin('attack');
    fight.combat.release('attack', target);
    return fight;
  };
  const plain = lostAfter(jump());
  assert.equal(plain, 50, 'a jump alone keeps nothing away');

  const fight = jump('second_jump');
  const { landed, rock } = fight.kit.style;
  near(lostAfter(fight), plain * (1 - landed.armorPct));
  near(lostAfter(fight, 3), plain * (1 - landed.armorPct) * (1 - rock.pct * 3));
  fight.pass(landed.seconds - 0.2);
  near(lostAfter(fight), plain * (1 - landed.armorPct));
  fight.combat.release('attack', target);
  fight.pass(landed.seconds - 0.2);
  near(lostAfter(fight), plain * (1 - landed.armorPct), 'the second landing starts it over');
  fight.pass(0.3);
  assert.equal(lostAfter(fight), plain, 'and then it is over');
});

// --- Beastmaster -------------------------------------------------------------

const hunter = knows('beastmaster');
const kindsOf = (fight) => fight.state.companions.filter(isActive).map(({ kind }) => kind);
const beast = (fight, kind) => fight.state.companions.find((companion) => companion.kind === kind);
// How often it bit, and how hard.
const bitesOf = (fight, kind) => fight.events.filter(({ type, companion }) => type === 'enemy-hit' && companion?.kind === kind).map(({ amount }) => amount);
// Goes on until the move with this id has been used.
function until(fight, target, id) {
  for (let presses = 0; presses < 12; presses += 1) {
    swing(fight, target, 1);
    if (movesOf(fight).at(-1) === id) return;
  }
  assert.fail(`no ${id}`);
}
// Nobody bites in these, so that only the hero counts.
const alone = (choice, enemies, fields) => {
  const fight = arena(choice, enemies, fields);
  for (const companion of fight.state.companions) companion.down = true;
  return fight;
};

test('Beastmaster: three ways to hunt, and the first skill decides', () => {
  const chain = (...entries) => arena(hunter(...entries), []).kit.chain.map(({ name }) => name).join(', ');
  assert.equal(chain(), 'Shot, Shot, Heavy Bolt');
  assert.equal(chain('second_wolf'), 'Shot, Shot, Howl');
  assert.equal(chain('stun_ray'), 'Shot, Shot, Shark Bite');
  assert.equal(chain('headshot'), 'Quick Shot, Big Bolt');
});

test('Beastmaster, Pack Leader: the howl drives the animals wild, and they bite faster', () => {
  const bites = (howls) => {
    const enemy = tank(0, 3);
    const fight = arena(hunter('second_wolf'), [enemy]);
    fight.pass(1.5);
    fight.state.combat.step = howls ? 2 : 0;
    swing(fight, enemy, 1);
    const before = bitesOf(fight, 'wolf').length;
    fight.pass(1.5);
    return bitesOf(fight, 'wolf').length - before;
  };
  assert.ok(bites(true) > bites(false), `${bites(true)} bites instead of ${bites(false)}`);
  // Key 5 howls, too, and calls more of them.
  const call = arena({ heroId: 'beastmaster' }, [tank(0, 5)]);
  const { extraBeasts, seconds } = call.kit.abilities.signature;
  call.use('signature');
  assert.equal(call.count('howl'), 1);
  assert.equal(call.state.combat.wild, seconds);
  assert.equal(kindsOf(call).length, 1 + extraBeasts.count);
  call.state.actionCooldowns.signature = 0;
  call.use('signature');
  assert.equal(kindsOf(call).length, 1 + extraBeasts.count, 'no more than that at once');
  call.pass(extraBeasts.seconds + 0.1);
  assert.deepEqual(kindsOf(call), ['wolf'], 'the visitors leave');
});

test('Beastmaster, Pack Leader: a second wolf, a third, a bull, and a stag', () => {
  assert.deepEqual(kindsOf(arena(hunter('second_wolf'), [])), ['wolf', 'secondWolf']);
  assert.deepEqual(kindsOf(arena(hunter(...three('second_wolf', 'third_wolf')), [])), ['wolf', 'secondWolf', 'thirdWolf']);
  const big = arena(hunter(...three('second_wolf', 'big_brothers')), []);
  const { maxHpPct } = heroes.roster.beastmaster.tree[0].skills[0].versions[1].levels[0].companionStats.wolf;
  near(beast(big, 'wolf').maxHp, arena(hunter(), []).state.companions[0].maxHp * (1 + maxHpPct));

  const row = [tank(0, 5), tank(0, 7), tank(6, 5)];
  const charging = arena(upTo('beastmaster', 'the_bull'), row);
  for (const companion of charging.state.companions) if (companion.kind !== 'bull') companion.down = true;
  charging.pass(4);
  assert.ok(charging.count('beast-charges') > 0);
  assert.ok(lost(row[0]) > 0 && lost(row[1]) > 0, 'everyone on its way');
  assert.ok(charging.events.some(({ type, enemy }) => type === 'tossed' && enemy === row[1]));
  assert.ok(charging.events.some(({ type, status }) => type === 'enemy-status' && status === 'stunned'));

  const healing = arena(upTo('beastmaster', 'the_stag'), [], { playerHp: 20 });
  const wolf = beast(healing, 'wolf');
  wolf.hp = Math.round(wolf.maxHp * 0.9);
  const { attackCooldown } = healing.kit.companions.stag;
  healing.pass(attackCooldown + 0.6);
  assert.ok(healing.state.playerHp > 20, 'whoever is hurt most');
  assert.equal(wolf.hp, Math.round(wolf.maxHp * 0.9));
  // It keeps harm away from whoever is near it, itself too, until it falls.
  const { stag } = healing.kit.companions;
  const { playerHp } = healing.state;
  healing.combat.hurt('hero', 15);
  near(playerHp - healing.state.playerHp, 15 * (1 - stag.shelter.pct));
  const guard = beast(healing, 'stag');
  healing.combat.hurt(guard, 10);
  assert.equal(guard.maxHp - guard.hp, Math.round(10 * (1 - stag.shelter.pct)), 'less than others, but it is hurt');
  healing.combat.hurt(guard, 9999);
  assert.equal(isActive(beast(healing, 'stag')), false, 'a stag can fall like the others');
  const alone = healing.state.playerHp;
  healing.combat.hurt('hero', 10);
  near(alone - healing.state.playerHp, 10, 'and protects nobody then');
  const king = arena(upTo('beastmaster', 'the_stag.king_of_the_forest'), [], { playerHp: 20 });
  const mate = beast(king, 'wolf');
  mate.hp = Math.round(mate.maxHp * 0.5);
  king.pass(attackCooldown + 0.6);
  assert.ok(king.state.playerHp > 20 && mate.hp > mate.maxHp * 0.5, 'everyone at once');
  const quiet = arena(upTo('beastmaster', 'the_stag.quiet_place'), []);
  quiet.combat.hurt('hero', 20);
  near(quiet.state.playerMaxHp - quiet.state.playerHp, 20 * (1 - quiet.kit.companions.stag.shelter.pct));
});

test('Beastmaster, Pack Leader: up again, and an alpha as big as a house', () => {
  const enemy = tank(0, 3);
  const fight = arena(hunter('second_wolf', 'up_again'), [enemy]);
  const [wolf, second] = fight.state.companions;
  fight.combat.hurt(wolf, 9999);
  second.hp = 5;
  assert.equal(isActive(wolf), false);
  until(fight, enemy, 'howl');
  assert.equal(isActive(wolf), true);
  near(wolf.hp, wolf.maxHp * fight.kit.passives.upAgain.hpPct);
  near(second.hp, 5 + second.maxHp * fight.kit.passives.upAgain.healPct);
  const you = arena(hunter(...three('up_again', 'you_too')), [enemy], { playerHp: 20 });
  you.use('signature');
  near(you.state.playerHp, 20 + you.state.playerMaxHp * you.kit.passives.upAgain.heroPct);

  const crowd = [tank(0, 3), tank(1.5, 3), tank(9, 3)];
  const giant = arena(upTo('beastmaster', 'the_alpha'), crowd);
  assert.equal(giant.use('skill1'), 'used');
  const [alpha] = giant.state.companions;
  giant.combat.hurt(alpha, 9999);
  assert.equal(isActive(alpha), true, 'nothing can hurt it');
  giant.pass(2);
  assert.ok(lost(crowd[0]) > 0 && lost(crowd[1]) > 0, 'a bite for everyone around');
  assert.equal(lost(crowd[2]), 0);
  giant.pass(giant.kit.abilities.skill1.seconds);
  giant.combat.hurt(alpha, 9999);
  assert.equal(isActive(alpha), false, 'only for a while');
});

test('Beastmaster, Pack Leader: kills keep them wild, blood makes them bite harder', () => {
  const [weak, other] = [foe(0, 3, { hp: 1 }), tank(0, 4)];
  const fight = alone(upTo('beastmaster', 'never_enough.wilder'), [weak, other], { playerHp: 20 });
  until(fight, other, 'howl');
  const { wild } = fight.state.combat;
  const [wolf] = fight.state.companions;
  Object.assign(wolf, { down: false, hp: 5 });
  swing(fight, weak, 1);
  const { seconds, wildPct, harderPct, healPct } = fight.kit.passives.neverEnough;
  about(fight.state.combat.wild, wild + seconds);
  near(wolf.hp, 5 + wolf.maxHp * healPct);
  near(fight.state.playerHp, 20 + fight.state.playerMaxHp * healPct, 'and the hero, too');
  wolf.down = false;
  fight.pass(1);
  near(bitesOf(fight, 'wolf')[0], fight.kit.companions.wolf.damage * (1 + wildPct + harderPct), 'harder while wild, and harder still for the kill');
  fight.pass(wild + seconds);
  assert.equal(fight.state.combat.wildKills, 0, 'until they calm down');

  const bite = (share) => {
    const enemy = tank(0, 1.5, { hp: 1e6 * share });
    const scent = arena(upTo('beastmaster', 'blood_scent'), [enemy]);
    scent.pass(1.5);
    return { amount: bitesOf(scent, 'wolf')[0], scent };
  };
  const { below, times } = bite(1).scent.kit.passives.bloodScent;
  near(bite(below - 0.1).amount, bite(1).amount * times);
});

test('what a hero learns first is on the first free key, whatever it is, and the next one after it', () => {
  const keysWith = (...learned) => arena({ heroId: 'beastmaster', learned }, []).kit.keys;
  const none = keysWith();
  assert.deepEqual([none.attack, none.signature, none.ultimate], ['1', '3', 'R']);
  const pathOf = (id) => upTo('beastmaster', id).learned;
  const storm = keysWith(...pathOf('storm_ray'));
  assert.deepEqual([storm.skill2, storm.skill1, storm.skill3], ['4', '5', '6'], 'whoever has none yet waits behind it');
  const bowFirst = [...pathOf('giant_crossbow'), ...pathOf('storm_ray'), ...pathOf('the_alpha')];
  const all = keysWith(...bowFirst);
  assert.deepEqual([all.skill3, all.skill2, all.skill1], ['4', '5', '6']);
  // Without the first one, the others move up.
  const left = keysWith(...bowFirst.filter((id) => id !== 'giant_crossbow'));
  assert.deepEqual([left.skill2, left.skill1, left.skill3], ['4', '5', '6']);
  assert.deepEqual(learnedInTurn(left), ['skill2', 'skill1', 'skill3']);
  // One that only changes what others do needs no key.
  const rocks = arena(berserker(...upTo('berserker', 'boulder').learned, 'rubble'), []).kit;
  assert.deepEqual([rocks.keys.extra, rocks.keys.skill3, rocks.keys.skill1, rocks.keys.skill2], ['4', '5', '6', '7'], 'behind Bloodthirst');
});

test('Beastmaster, Aqua Master: a shark swims where the wolf ran, and is as strong', () => {
  const enemy = tank(0, 3);
  const fight = arena(upTo('beastmaster', 'stun_ray'), [enemy]);
  const { wolf } = fight.kit.companions;
  assert.deepEqual([wolf.name, wolf.swims, fight.kit.abilities.signature.name], ['Shark', 'shark', 'Call the Sharks']);
  const { wolf: other } = arena(hunter(), []).kit.companions;
  assert.deepEqual([other.name, other.swims], ['Wolf', undefined], 'only for an Aqua Master');
  for (const stat of ['maxHp', 'damage', 'wardenDamage', 'speed', 'attackRange', 'attackCooldown', 'windup']) assert.equal(wolf[stat], other[stat], stat);
  assert.equal(fight.use('signature'), 'used');
  fight.pass(0.5);
  assert.deepEqual(kindsOf(fight), ['wolf', 'wolf', 'wolf'], 'key 5 calls more of the same');
  // What a Pack Leader teaches works on it, and the second one is a real wolf.
  const both = arena(besides('beastmaster', 'ray_guard', 'the_alpha'), [enemy]);
  const wolves = arena(besides('beastmaster', 'ray_guard', 'second_wolf'), [enemy]).kit;
  assert.deepEqual([both.kit.style.name, wolves.style.name], ['Aqua Master', 'Aqua Master']);
  assert.deepEqual([both.kit.companions.wolf.swims, wolves.companions.wolf.swims, wolves.companions.secondWolf.swims], ['shark', 'shark', undefined]);
  both.use('skill1');
  both.combat.hurt(beast(both, 'wolf'), 9999);
  assert.equal(isActive(beast(both, 'wolf')), true, 'nothing can hurt an alpha');
});

test('Beastmaster, Aqua Master: every Charge makes the next blow against you harder', () => {
  const hurt = (charges) => {
    const fight = arena(upTo('beastmaster', 'stun_ray'), []);
    fight.state.combat.charges = charges;
    fight.combat.hurt('hero', 50);
    return { lost: fight.state.playerMaxHp - fight.state.playerHp, fight };
  };
  const { lost: calm, fight } = hurt(0);
  near(hurt(5).lost, calm * (1 + 5 * fight.kit.style.charge.exposedPct));
});

test('Beastmaster, Pack Leader: a herd runs through the whole room, and the animals stand in the way', () => {
  const crowd = [tank(0, 4), tank(6, 10), tank(-5, -6)];
  const herd = alone(upTo('beastmaster', 'stampede'), crowd);
  until(herd, crowd[0], 'howl');
  // The howl got them up again.
  for (const companion of herd.state.companions) companion.down = true;
  const before = crowd.map(lost);
  swing(herd, crowd[0], 1);
  herd.pass(2.5);
  const { damage } = moveOf(herd, 'stampede');
  crowd.forEach((enemy, index) => near(lost(enemy) - before[index], damage));
  const target = tank(0, 4);
  const twice = alone(upTo('beastmaster', 'stampede.and_back'), [target]);
  twice.state.combat.step = 3;
  swing(twice, target, 1);
  twice.pass(2.5);
  assert.equal(twice.count('trampled'), 2);

  const near1 = tank(0, 2);
  const wall = arena(upTo('beastmaster', 'living_wall.shoulder'), [near1]);
  const wolf = beast(wall, 'wolf');
  Object.assign(wolf, { x: 0, z: 4 });
  assert.ok(!wall.combat.victimsFor(near1).includes('hero'), 'it cares for nobody else');
  wall.combat.hurt('hero', 20);
  near(wall.state.playerMaxHp - wall.state.playerHp, 20 * (1 - wall.kit.passives.wall.shelterPct));
  assert.ok(wolf.maxHp > arena({ heroId: 'beastmaster' }, []).state.companions[0].maxHp * 1.25);
  for (const companion of wall.state.companions) Object.assign(companion, { x: 0, z: 40 });
  assert.ok(wall.combat.victimsFor(near1).includes('hero'), 'too far away');
});

test('Beastmaster, Aqua Master: a shark bites everyone in front of the hero, and every attack leaves a Charge', () => {
  const [close, behindIt, beside, atTheBack] = [tank(0, 3), tank(0.5, 9), tank(8, 3), tank(0, -4)];
  const fight = alone(hunter('stun_ray'), [close, behindIt, beside, atTheBack]);
  fight.state.combat.rayWait = Infinity;
  swing(fight, close, 2);
  assert.equal(fight.state.combat.charges, 2);
  const before = [close, behindIt, beside, atTheBack].map(lost);
  swing(fight, close, 1);
  assert.equal(lost(close), before[0], 'it needs a moment to come up');
  fight.pass(0.4);
  const { damage } = moveOf(fight, 'bite');
  [close, behindIt, beside, atTheBack].forEach((enemy, index) => near(lost(enemy) - before[index], index < 2 ? damage : 0));
  swing(fight, close, 6);
  assert.deepEqual([fight.state.combat.charges, fight.count('fully-charged')], [5, 1], 'and no more than five');
  // Whoever it was sent to is gone, so it takes somebody else.
  fight.state.combat.step = 2;
  close.dead = true;
  const last = lost(behindIt);
  fight.combat.release('attack', close);
  fight.pass(0.4);
  assert.ok(lost(behindIt) > last);
});

test('Beastmaster, Aqua Master: the Storm Ray lasts longer with every Charge, and spends them', () => {
  const strikes = (choice, charges) => {
    const enemies = [tank(0, 5, { awake: true }), tank(-14, 11, { awake: true })];
    const fight = alone(choice, enemies);
    Object.assign(fight.state.combat, { charges, rayWait: Infinity, diveWait: Infinity });
    assert.equal(fight.use('skill2', enemies[0]), 'used');
    assert.equal(fight.state.combat.charges, 0);
    fight.pass(14);
    near(lost(enemies[0]), lost(enemies[1]), 'everyone in the room');
    return { times: fight.count('storm-ray-strikes'), amount: lost(enemies[0]), ability: fight.kit.abilities.skill2 };
  };
  const plain = upTo('beastmaster', 'storm_ray');
  const [none, full] = [strikes(plain, 0), strikes(plain, 5)];
  const { seconds, perCharge, every, damage } = none.ability;
  assert.deepEqual([none.times, full.times], [seconds / every, (seconds + perCharge * 5) / every]);
  near(none.amount, damage * none.times);
  assert.ok(strikes(upTo('beastmaster', 'storm_ray.endless_glide'), 5).times > full.times * 1.5);
  const high = strikes(upTo('beastmaster', 'storm_ray.high_voltage'), 5);
  about(high.amount, high.times * high.ability.damage * (1 + high.ability.chargePct * 5));
  // Whoever takes it back while it is up there has it no more.
  const enemy = tank(0, 5, { awake: true });
  const fight = alone(plain, [enemy]);
  fight.use('skill2', enemy);
  fight.pass(1.2);
  fight.learn();
  const before = lost(enemy);
  fight.pass(3);
  assert.equal(lost(enemy), before);
});

test('Beastmaster, Aqua Master: a ray glides over everyone in its way, and stuns them', () => {
  const glide = (entry) => {
    const enemies = [tank(0, 6, { awake: true }), tank(0, 12, { awake: true }), tank(4, 6, { awake: true }), tank(30, 6)];
    const fight = alone(upTo('beastmaster', entry), enemies);
    fight.pass(2);
    return { fight, enemies, stunRay: fight.kit.passives.stunRay };
  };
  const { fight, enemies, stunRay } = glide('stun_ray');
  enemies.forEach((enemy, index) => near(lost(enemy), index < 2 ? stunRay.damage : 0));
  assert.ok(fight.events.some(({ type, status }) => type === 'enemy-status' && status === 'stunned'));
  fight.pass(stunRay.every);
  near(lost(enemies[0]), stunRay.damage * 2, 'by itself, again and again');
  for (const enemy of enemies) enemy.awake = false;
  fight.pass(stunRay.every * 2);
  assert.equal(fight.count('ray-glides'), 2, 'only in a fight');
  const wide = glide('stun_ray.wall_to_wall');
  near(lost(wide.enemies[2]), wide.stunRay.damage);
  assert.ok(glide('stun_ray.out_cold').stunRay.stun.seconds > stunRay.stun.seconds * 2);
});

test('Beastmaster, Aqua Master: now and then a shot is a shark that goes through everyone', () => {
  const shoot = (entry, presses) => {
    const row = [tank(0, 4), tank(0.4, 12), tank(2, 12)];
    const fight = alone(upTo('beastmaster', entry), row);
    // Shots only: the bite would come up between them.
    for (let press = 0; press < presses; press += 1) {
      fight.state.combat.step = 0;
      swing(fight, row[0], 1);
    }
    fight.pass(1);
    return { row, fight, torpedo: fight.kit.passives.torpedo };
  };
  const { row, fight, torpedo } = shoot('shark_torpedo', 5);
  assert.equal(fight.count('torpedo'), 1);
  near(lost(row[0]), moveOf(fight, 'shot1').damage * 4 + torpedo.damage, 'the shark is there instead of the shot');
  near(lost(row[1]), torpedo.damage);
  assert.equal(lost(row[2]), 0);
  assert.deepEqual(row.map((enemy) => fight.events.some(({ type, status, enemy: who }) => type === 'enemy-status' && status === 'stunned' && who === enemy)), [true, true, false], 'and nobody it went through can move');
  assert.equal(shoot('shark_torpedo.every_other_shark', 6).fight.count('torpedo'), 3);
  const great = shoot('shark_torpedo.great_white', 5);
  near(lost(great.row[2]), great.torpedo.damage, 'a wide one');
});

test('Beastmaster, Aqua Master: a dolphin dives into the biggest crowd by itself', () => {
  const dive = (entry) => {
    const [close, ...crowd] = [[0, 4], [8, 8], [9.5, 8], [8, 9.5], [13, 8]].map(([x, z]) => tank(x, z, { awake: true }));
    const fight = alone(upTo('beastmaster', entry), [close, ...crowd]);
    fight.state.combat.rayWait = Infinity;
    return { close, crowd, fight, passive: fight.kit.passives.dive };
  };
  const { close, crowd, fight, passive } = dive('dolphin_dive');
  fight.pass(0.4);
  assert.deepEqual([fight.count('dolphin-dives'), lost(crowd[0])], [1, 0], 'it is still in the air');
  // It comes down on whoever it is after, even if they have moved on.
  for (const enemy of crowd) enemy.z += 1;
  fight.pass(0.4);
  assert.deepEqual([close, ...crowd].map((enemy) => Math.round(lost(enemy) / passive.damage)), [0, 1, 1, 1, 0]);
  assert.equal(crowd[0].shocks, 0, 'nobody counts shocks without Overload');
  fight.pass(passive.every);
  assert.equal(fight.count('dolphin-lands'), 2, 'again and again');
  // Nobody is left where it was going, so it only makes a splash.
  const gone = dive('dolphin_dive');
  gone.fight.pass(0.3);
  gone.crowd.forEach((enemy) => { enemy.dead = true; });
  gone.fight.pass(0.5);
  assert.deepEqual([gone.fight.count('dolphin-lands'), lost(gone.close)], [1, 0]);
  // Whoever is soaked takes more from everything, a boss included.
  const boss = tank(0, 5, { awake: true, boss: true, tough: true });
  const wet = alone(upTo('beastmaster', 'dolphin_dive'), [boss]);
  Object.assign(wet.state.combat, { rayWait: Infinity });
  const dry = press(wet, boss);
  wet.pass(0.7);
  const { expose } = wet.kit.passives.dive;
  about(press(wet, boss), dry * (1 + expose.pct));
  wet.pass(expose.seconds);
  wet.state.combat.step = 0;
  about(press(wet, boss), dry, 'and is dry again');
  const through = dive('dolphin_dive.soaked_through').passive.expose;
  assert.ok(through.pct > expose.pct && through.seconds > expose.seconds);

  const second = dive('dolphin_dive.second_dive');
  second.fight.pass(0.7);
  assert.deepEqual([second.fight.count('dolphin-lands'), lost(second.close)], [1, 0]);
  second.fight.pass(0.6);
  assert.equal(second.fight.count('dolphin-lands'), 2);
  near(lost(second.close) + lost(second.crowd[3]), second.passive.damage, 'somebody who was still dry');
  second.fight.pass(2);
  assert.equal(second.fight.count('dolphin-lands'), 2, 'and no third time');
  // It is an animal of the sea, too.
  const shocked = alone(hunter('stun_ray', 'dolphin_dive', 'dolphin_dive', 'overload'), [tank(0, 5, { awake: true })]);
  shocked.state.combat.rayWait = Infinity;
  shocked.pass(shocked.kit.passives.dive.every * 2 + 1.5);
  assert.equal(shocked.count('overloads'), 1);
});

test('Beastmaster, Aqua Master: the ray and the dolphin never come at the same moment, and both keep their pace', () => {
  for (const learned of [['stun_ray', 'dolphin_dive'], ['stun_ray', 'dolphin_dive', 'dolphin_dive'], ['stun_ray', 'stun_ray', 'dolphin_dive'], ['stun_ray', 'stun_ray', 'dolphin_dive', 'dolphin_dive']]) {
    const fight = alone(hunter(...learned), [tank(0, 5, { awake: true })]);
    const { stunRay, dive } = fight.kit.passives;
    const came = [];
    for (let time = 0; time < 84; time += 0.1) {
      const before = ['ray-glides', 'dolphin-dives'].map((type) => fight.count(type));
      fight.pass(0.1);
      ['ray-glides', 'dolphin-dives'].forEach((type, index) => { if (fight.count(type) > before[index]) came.push({ type, time }); });
    }
    assert.equal(came[0].type, 'ray-glides');
    for (let index = 1; index < came.length; index += 1) assert.ok(came[index].time - came[index - 1].time > 1.85, `${learned}: ${came[index - 1].time} and ${came[index].time}`);
    if (stunRay.every === dive.every) assert.ok(Math.abs(came[1].time - dive.every / 2) < 0.25, 'half a beat later');
    for (const [type, { every }] of [['ray-glides', stunRay], ['dolphin-dives', dive]]) {
      assert.ok(Math.abs(came.filter((one) => one.type === type).length - 84 / every) <= 1.6, `${learned}: ${type} came ${came.filter((one) => one.type === type).length} times`);
    }
  }
});

test('Beastmaster, Aqua Master: the third shock on the same enemy explodes', () => {
  const [target, close, away] = [tank(0, 5), tank(2.7, 5), tank(9, 5)];
  const shocks = (entry) => {
    for (const enemy of [target, close, away]) Object.assign(enemy, { hp: enemy.maxHp, shocks: 0 });
    const fight = alone(upTo('beastmaster', entry), [target, close, away]);
    // Every row above it leads past other animals, so only the bites count here.
    Object.assign(fight.state.combat, { rayWait: Infinity, diveWait: Infinity, zapWait: Infinity, dryShots: -99 });
    return {
      fight,
      bite(times) {
        for (let index = 0; index < times; index += 1) {
          fight.state.combat.step = 2;
          swing(fight, target, 1);
          fight.pass(0.4);
        }
        return fight.count('overloads');
      },
    };
  };
  const plain = shocks('overload');
  assert.equal(plain.bite(2), 0);
  const before = lost(close);
  assert.equal(plain.bite(1), 1);
  assert.ok(lost(close) > before && lost(away) === 0);
  assert.equal(plain.bite(3), 2, 'and it starts again');
  assert.equal(shocks('overload.short_fuse').bite(4), 2);
  // An explosion is no shock itself, or it would never end.
  const wide = shocks('overload.blackout');
  wide.fight.state.playerHp = 20;
  assert.equal(wide.bite(3), 1);
  near(wide.fight.state.playerHp, 20 + wide.fight.state.playerMaxHp * wide.fight.kit.passives.overload.healPct);
  assert.equal(target.shocks, 0);
});

test('Beastmaster, Aqua Master: Charges make every blow harder, and take it through a shield', () => {
  const shot = (entry, charges, shield = 0) => {
    const enemy = tank(0, 5, { shield, maxShield: shield });
    const fight = alone(upTo('beastmaster', entry), [enemy]);
    Object.assign(fight.state.combat, { charges, rayWait: Infinity, diveWait: Infinity, dryShots: -99 });
    swing(fight, enemy, 1);
    return { amount: lost(enemy), charged: fight.kit.passives.charged, fight };
  };
  const { amount: plain, charged } = shot('charged_up', 0);
  about(shot('charged_up', 5).amount, plain * (1 + charged.pct * 5));
  assert.equal(shot('charged_up', 0, 1e5).amount, 0);
  near(shot('charged_up', 5, 1e5).amount, plain * (1 + charged.pct * 5) * charged.through * 5);
  const whole = shot('charged_up.nothing_stops_it', 5, 1e5);
  about(whole.amount, shot('charged_up.nothing_stops_it', 5).amount, 'no shield is any use');
  const battery = shot('charged_up.ten_charges', 9);
  assert.equal(battery.charged.through, alone(upTo('beastmaster', 'charged_up', 2), []).kit.passives.charged.through, 'and each of them is worth as much as before');
  const ten = battery.fight;
  assert.deepEqual([ten.state.combat.charges, ten.count('fully-charged')], [10, 1]);

  // Whoever has all of them gets a little health back with every attack.
  const healed = (before) => {
    const enemy = tank(0, 5);
    const fight = alone(upTo('beastmaster', 'charged_up'), [enemy], { playerHp: 20 });
    Object.assign(fight.state.combat, { charges: before, rayWait: Infinity, diveWait: Infinity, dryShots: -99 });
    swing(fight, enemy, 5 - before + 4);
    return { back: fight.state.playerHp - 20, fight };
  };
  const { back, fight: full } = healed(5);
  about(back, Math.floor(full.state.playerMaxHp * full.kit.passives.charged.healPct * 4), 'four of them');
  near(healed(1).back, back, 'and none on the way there');
});

test('Beastmaster, Aqua Master: a small ray zaps whoever comes close', () => {
  const [close, away] = [tank(0, 1.5, { awake: true }), tank(0, 5.4, { awake: true })];
  const zaps = (entry) => {
    for (const enemy of [close, away]) enemy.hp = enemy.maxHp;
    const fight = alone(upTo('beastmaster', entry), [close, away]);
    Object.assign(fight.state.combat, { rayWait: Infinity, diveWait: Infinity });
    fight.pass(2.5);
    return { fight, guard: fight.kit.passives.rayGuard };
  };
  const plain = zaps('ray_guard');
  // The third shock explodes, too.
  near(lost(close), plain.guard.damage * 3 + plain.fight.kit.passives.overload.damage);
  assert.equal(lost(away), 0);
  zaps('ray_guard.three_rays');
  assert.ok(lost(away) > 0);
  const { fight, guard } = zaps('ray_guard.shock_absorber');
  const { playerHp } = fight.state;
  fight.combat.hurt('hero', 50);
  assert.deepEqual([fight.state.playerHp, fight.count('ray-saves')], [playerHp, 1], 'the ray takes the first blow');
  fight.combat.hurt('hero', 50);
  near(playerHp - fight.state.playerHp, 50 * (1 - guard.armorPct));
  fight.pass(guard.saves);
  fight.combat.hurt('hero', 50);
  assert.equal(fight.count('ray-saves'), 2, 'and one more every so often');
});

test('Beastmaster, Aqua Master: the sharks grow with everyone who falls, and swallow the weak', () => {
  const bite = (entry, fallen, fields = {}) => {
    const enemy = tank(0, 4, fields);
    const gone = Array.from({ length: fallen }, () => foe(0, 50, { hp: 0, dead: true }));
    const fight = alone(upTo('beastmaster', entry), [enemy, ...gone]);
    Object.assign(fight.state.combat, { step: 2, rayWait: Infinity, diveWait: Infinity, dryShots: -99 });
    const before = lost(enemy);
    swing(fight, enemy, 1);
    fight.pass(0.4);
    return { enemy, fight, amount: lost(enemy) - before, megalodon: fight.kit.passives.megalodon };
  };
  const small = bite('megalodon', 0);
  const { pct, most } = small.megalodon;
  // Every kill is worth a level, too, so compare with somebody who has no such shark.
  const without = bite('shark_torpedo', 40);
  about(bite('megalodon', 40).amount / without.amount, 1 + pct * 40);
  assert.ok(bite('megalodon', 40).fight.combat.sharkSize() > small.fight.combat.sharkSize());
  const [full, more] = [most, most + 30].map((fallen) => bite('megalodon', fallen).fight.combat.sharkSize());
  assert.equal(full, more, 'and then it is as big as it gets');

  const weak = { hp: 3e5 };
  const eaten = bite('megalodon.swallowed_whole', 0, weak);
  assert.deepEqual([eaten.enemy.dead, eaten.fight.count('swallowed')], [true, 1]);
  for (const fields of [{ hp: 5e5 }, { ...weak, tough: true }, { ...weak, boss: true }, { ...weak, shield: 1e5 }]) {
    assert.equal(bite('megalodon.swallowed_whole', 0, fields).enemy.dead, false, JSON.stringify(fields));
  }
});

test('Beastmaster, Aqua Master: after so many attacks a trident falls out of the sky', () => {
  const [target, close, away] = [tank(0, 5), tank(2, 5), tank(5, 5)];
  const fall = (entry, presses) => {
    for (const enemy of [target, close, away]) enemy.hp = enemy.maxHp;
    const fight = alone(upTo('beastmaster', entry), [target, close, away]);
    Object.assign(fight.state.combat, { rayWait: Infinity, diveWait: Infinity, zapWait: Infinity, dryShots: -99 });
    for (let press = 0; press < presses; press += 1) {
      fight.state.combat.step = 0;
      swing(fight, target, 1);
    }
    fight.pass(0.6);
    return fight;
  };
  assert.equal(fall('thunder_trident', 7).count('trident-lands'), 0);
  const { trident } = fall('thunder_trident', 8).kit.passives;
  about(lost(close), trident.damage);
  assert.equal(lost(away), 0);
  assert.equal(fall('thunder_trident.again_and_again', 8).count('trident-lands'), 2);
  assert.ok(fall('thunder_trident.sea_gods_own', 8).count('enemy-status') > 0);
  assert.ok(lost(away) > 0 && away.stunTimer > 0);
});

// Quick shots at this one until its weak spot is wide open.
const openUp = (fight, target) => swing(fight, target, fight.kit.style.aim.steps - fight.state.combat.aim);
const sniperIds = (fight) => movesOf(fight).join(' ');

test('Beastmaster, Sniper: five quick shots open a weak spot, and one big bolt goes into it', () => {
  const [boss, other] = [tank(0, 6), tank(5, 6)];
  const fight = alone(hunter('headshot'), [boss, other]);
  const { steps, times } = fight.kit.style.aim;
  const { damage } = moveOf(fight, 'pierce');
  openUp(fight, boss);
  assert.equal(fight.state.combat.aim, steps);
  fight.pass(1);
  const before = lost(boss);
  swing(fight, boss, 1);
  fight.pass(1);
  near(lost(boss) - before, damage * times);
  assert.equal(sniperIds(fight), [...Array(steps).fill('shot1'), 'pierce'].join(' '));
  assert.deepEqual([fight.state.combat.aim, lost(other)], [0, 0], 'it starts over, and nobody else was hit');

  // Only one enemy can have it.
  swing(fight, boss, 3);
  swing(fight, other, 1);
  assert.deepEqual([fight.state.combat.aim, fight.state.combat.aimId], [1, other.id]);
  // Neither waiting nor walking closes it, but a blow does, by one step.
  swing(fight, other, 2);
  fight.hero.x = 3;
  fight.pass(9);
  assert.equal(fight.state.combat.aim, 3);
  fight.combat.hurt('hero', 5);
  assert.equal(fight.state.combat.aim, 2);
  // A bolt at somebody else is an ordinary one, and closes it.
  openUp(fight, other);
  const had = lost(boss);
  swing(fight, boss, 1);
  fight.pass(1);
  near(lost(boss) - had, damage);
  assert.equal(fight.state.combat.aim, 0);
  // It goes with whoever has it.
  openUp(fight, other);
  other.dead = true;
  fight.pass(0.1);
  assert.deepEqual([fight.state.combat.aimId, fight.kit.chain[0].id], [null, fight.combat.abilityFor('attack').id]);
  const close = tank(0, 3);
  const guarded = arena(hunter('headshot'), [close]);
  assert.equal(guarded.combat.victimsFor(close).includes('hero'), false, 'the wolf stands guard');
});

test('Beastmaster, Sniper: whoever is in the way stops the big bolt, and the weak spot stays open', () => {
  const [boss, small] = [tank(0, 9), tank(9, 3)];
  const fight = alone(hunter('headshot'), [boss, small]);
  openUp(fight, boss);
  fight.pass(1);
  const before = lost(boss);
  Object.assign(small, { x: 0, z: 3 });
  assert.equal(fight.use('attack', boss), 'used');
  assert.equal(fight.use('attack', boss), 'used', 'the next one goes at once');
  fight.pass(1);
  near(lost(small), moveOf(fight, 'pierce').damage * 2);
  assert.deepEqual([lost(boss), fight.state.combat.aim, fight.count('bolt-blocked')], [before, fight.kit.style.aim.steps, 2]);
  small.x = 9;
  swing(fight, boss, 1);
  fight.pass(1);
  assert.ok(lost(boss) > before && fight.state.combat.aim === 0);
  // A blow while the hero already draws the big bolt does not take it back.
  openUp(fight, boss);
  fight.combat.begin('attack');
  fight.combat.hurt('hero', 5);
  fight.combat.release('attack', boss);
  assert.equal(movesOf(fight).at(-1), 'pierce');
});

test('Beastmaster, Sniper: heads, distance, and steady hands', () => {
  const enemy = tank(0, 5);
  const head = alone(hunter('headshot'), [enemy]);
  const { chance, times } = head.kit.passives.headshot;
  const shots = Array.from({ length: Math.round(1 / chance) * 2 }, () => {
    head.state.combat.aim = 0;
    return press(head, enemy);
  });
  const best = Math.max(...shots);
  near(best, Math.min(...shots) * times);
  assert.equal(shots.filter((amount) => amount === best).length, 2);
  assert.ok(enemy.stunTimer > 0);

  const [far, close] = [tank(0, 8), tank(0, 0.8)];
  const eye = alone(upTo('beastmaster', 'far_away'), [far, close]);
  const { farAway: { pct, at } } = eye.kit.passives;
  const { damage } = eye.kit.chain[0];
  const calmly = (fight, target) => {
    // None of these goes through the head.
    Object.assign(fight.state.combat, { aim: 0, shots: 0 });
    return press(fight, target);
  };
  near(calmly(eye, far), damage * (1 + pct * Math.min(1, 8 / at)));
  near(calmly(eye, close), damage * (1 + pct * (0.8 / at)));
  const { range } = eye.kit.chain[0];
  const eagle = arena(upTo('beastmaster', 'far_away.eagle_eye'), [tank(0, range + 3)]);
  assert.equal(eagle.use('attack', tank(0, range + 3)), 'used', 'farther than any other');

  const target = tank(0, 5);
  // Strong enough that no part of a point is rounded away.
  const still = alone({ ...hunter('headshot', ...three('steady_hands', 'like_a_rock')), level: 30 }, [target]);
  target.awake = true;
  still.pass(0.1);
  const hits = [0, 1, 2].map(() => calmly(still, target));
  assert.ok(hits[0] < hits[1] && hits[1] < hits[2]);
  still.combat.hurt('hero', 20);
  near(still.state.playerMaxHp - still.state.playerHp, 20 * (1 - still.kit.passives.steady.armorPct));
  still.hero.x = 1;
  still.pass(0.1);
  near(calmly(still, target), hits[0], 'a step, and it starts over');
});

test('Beastmaster, Sniper: a leap back after the big bolt, with one more shot', () => {
  const boss = tank(0, 3, { awake: true });
  const hop = alone(hunter(...three('hop_back', 'head_start'), 'steady_hands'), [boss]);
  const { meters, steps } = hop.kit.passives.hopBack;
  hop.pass(0.1);
  openUp(hop, boss);
  swing(hop, boss, 1);
  const { steady } = hop.state.combat;
  hop.pass(0.5);
  about(-hop.hero.z, meters);
  assert.deepEqual([hop.count('back-shot'), hop.state.combat.aim], [1, steps]);
  assert.equal(hop.state.combat.steady, steady, 'a leap is not a step');

  // Never farther than the next shot reaches.
  const distant = tank(0, hop.kit.chain[0].range * 0.8);
  const edge = alone(hunter(...three('hop_back', 'parting_shot')), [distant]);
  openUp(edge, distant);
  swing(edge, distant, 1);
  edge.pass(0.5);
  assert.ok(edge.hero.z <= 0 && edge.hero.z > -0.7 && edge.hero.z < -0.2);
  swing(edge, distant, 1);

  // When the bolt was the end of them, the shot is for somebody else.
  const [first, next] = [tank(0, 5, { hp: 1e6 }), tank(4, 5, { awake: true })];
  const on = alone(hunter(...three('hop_back', 'parting_shot')), [first, next]);
  openUp(on, first);
  on.pass(0.5);
  first.hp = 1;
  swing(on, first, 1);
  on.pass(1);
  assert.deepEqual([first.dead, on.state.combat.aimId], [true, next.id]);
  assert.ok(lost(next) > 0);
});

test('Beastmaster, Sniper: what a big bolt leaves in the weak spot', () => {
  // Shoots a big bolt into it, and says how hard that was.
  const finish = (fight, target) => {
    openUp(fight, target);
    fight.pass(1);
    const before = lost(target);
    swing(fight, target, 1);
    fight.pass(0.2);
    return lost(target) - before;
  };
  const [enemy, boss] = [tank(0, 6), tank(0, 6, { boss: true })];
  const still = (id, target) => {
    const fight = alone(upTo('beastmaster', `hold_still.${id}`), [target]);
    openUp(fight, target);
    target.pendingEnemyAttack = { kind: 'cast', label: 'LEAP', interruptible: false, move: {}, shapes: [] };
    swing(fight, target, 1);
    fight.pass(0.2);
    return target;
  };
  assert.ok(still('nailed_down', enemy).stunTimer > still('nailed_down', boss).stunTimer && boss.stunTimer > 0);
  assert.ok(boss.pendingEnemyAttack, 'a leap goes on');
  assert.equal(still('bad_moment', boss).pendingEnemyAttack, null);

  const ox = tank(0, 6);
  const plain = alone(upTo('beastmaster', 'trophy_hunter.last_shot'), [ox]);
  const { trophy: { pct: most, below, lowPct } } = plain.kit.passives;
  const { damage, wardenDamage } = moveOf(plain, 'pierce');
  const ordinary = finish(plain, ox) / damage;
  for (const [share, harder] of [[1, most], [below * 0.9, lowPct]]) {
    const prey = tank(0, 6, { boss: true });
    prey.hp = prey.maxHp * share;
    const hunt = alone(upTo('beastmaster', 'trophy_hunter.last_shot'), [prey]);
    about(finish(hunt, prey) / wardenDamage, ordinary * (1 + harder), `with ${share} left`);
  }
});

test('Beastmaster, Sniper: a twin of straw draws the blows, and then waits for the next time', () => {
  const [boss, far] = [tank(0, 6, { boss: true, awake: true }), tank(0, 20, { awake: true })];
  const fight = alone(upTo('beastmaster', 'straw_twin.last_straw'), [boss, far]);
  const { kind, seconds, every } = fight.kit.style.twin;
  const twins = () => fight.state.companions.filter((companion) => companion.kind === kind);
  fight.pass(0.1);
  const [twin] = twins();
  assert.ok(twin.z > 0 && twin.z < boss.z, 'between the hero and the closest enemy');
  assert.deepEqual(fight.combat.victimsFor(boss), [twin]);
  assert.ok(fight.combat.victimsFor(far).includes('hero'), 'only those close to it');
  const before = lost(boss);
  fight.pass(seconds - 1);
  assert.deepEqual([twin.x, lost(boss), twins().length], [0, before, 1], 'it only stands there');
  fight.pass(1.1);
  assert.deepEqual([twins().length, fight.combat.victimsFor(boss).includes('hero')], [0, true]);
  fight.pass(every - seconds - 1);
  assert.equal(twins().length, 0);
  fight.pass(1);
  assert.equal(twins().length, 1);
  // It can fall, too.
  fight.combat.hurt(twins()[0], 1e6);
  fight.pass(0.1);
  assert.equal(twins().length, 0);

  // Nobody has seen the hero, or nobody is close.
  for (const foes of [[tank(0, 6)], [far]]) {
    const calm = alone(upTo('beastmaster', 'straw_twin'), foes);
    calm.pass(1);
    assert.equal(calm.count('twin-stands'), 0);
  }
});

test('Beastmaster, Sniper: a companion is sturdier and louder, and only for a Sniper', () => {
  const enemy = tank(0, 6, { awake: true });
  const wolfOf = (fight) => fight.state.companions.find(({ kind }) => kind === 'wolf');
  const goesFor = (fight, meters) => {
    Object.assign(wolfOf(fight), { x: enemy.x + meters, z: enemy.z });
    return fight.combat.victimsFor(enemy).includes('hero') ? 'anybody' : 'the wolf';
  };
  const level = 30;
  const plain = arena({ ...hunter('headshot'), level }, [enemy]);
  const loud = arena({ ...upTo('beastmaster', 'companion.loud_bark'), level }, [enemy]);
  const { hpPct, reach } = loud.kit.style.companion;
  about(wolfOf(loud).maxHp / wolfOf(plain).maxHp, 1 + hpPct);
  assert.deepEqual([goesFor(plain, reach - 0.1), goesFor(loud, reach - 0.1), goesFor(loud, reach + 0.1)], ['anybody', 'the wolf', 'anybody']);

  // Whoever fights in another way has learned them for nothing.
  const pack = (id) => {
    const learned = [...upTo('beastmaster', 'stampede.and_back').learned, ...upTo('beastmaster', id).learned];
    return arena({ heroId: 'beastmaster', learned: normalizeLearned(heroes.roster.beastmaster, learned), level }, [enemy]);
  };
  const both = pack('companion');
  assert.deepEqual([both.kit.style.name, wolfOf(both).maxHp], ['Pack Leader', wolfOf(pack('headshot')).maxHp]);
  const twins = pack('straw_twin');
  twins.pass(1);
  assert.equal(twins.count('twin-stands'), 0);
});

test('Beastmaster, Sniper: every press is a big bolt while the giant crossbow stands', () => {
  const enemy = tank(0, 6);
  const fight = alone(upTo('beastmaster', 'giant_crossbow'), [enemy]);
  swing(fight, enemy, 1);
  assert.equal(fight.use('skill3'), 'used');
  swing(fight, enemy, 2);
  fight.combat.hurt('hero', 5);
  assert.equal(fight.state.combat.aim, 3, 'each opens the weak spot, and nothing closes it');
  swing(fight, enemy, 3);
  assert.deepEqual(movesOf(fight).slice(-5), Array(5).fill('pierce'));
  assert.ok(fight.events.filter(({ type }) => type === 'big-bolt').every(({ isWeak }) => !isWeak));
  fight.pass(fight.kit.abilities.skill3.seconds + 0.1);
  swing(fight, enemy, 1);
  assert.equal(fight.events.filter(({ type }) => type === 'big-bolt').at(-1).isWeak, true, 'one last bolt right into it');

  // Whoever fights in another way can use it, too.
  const pack = alone(besides('beastmaster', 'second_wolf', 'giant_crossbow'), [enemy]);
  pack.use('skill3');
  swing(pack, enemy, 1);
  assert.deepEqual([pack.kit.style.name, movesOf(pack).at(-1), pack.state.combat.aimId], ['Pack Leader', 'pierce', null]);

  const strings = alone(upTo('beastmaster', 'giant_crossbow.three_strings'), [tank(0, 6), tank(1.1, 6)]);
  strings.use('skill3');
  swing(strings, enemy, 1);
  assert.equal(strings.count('big-bolt'), 3);
});
