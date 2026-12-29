// What each skill does, at its first level and as either of its two versions. The
// numbers come from world.json, so tuning one never needs a change here.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { isActive } from '../src/game/companions.js';
import { learnBlock, normalizeLearned } from '../src/game/skill-tree.js';
import { CHAIN_SECONDS, MOST_AXES, MOST_STONES } from '../src/game/styles.js';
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

// --- Mage --------------------------------------------------------------------

test('Mage, Fire: a hotter flame, on one enemy or for longer', () => {
  const first = arena(upTo('mage', 'firestarter'), [tank(0, 5)]);
  assert.deepEqual([first.kit.abilities.attack.castWhileMoving, first.kit.abilities.signature.castWhileMoving], [true, true]);

  const [one, other] = [tank(0, 5), tank(2, 5)];
  const heat = arena(upTo('mage', 'firestarter.white_heat'), [one, other]);
  const { heat: { pct, max }, damage, damagePct } = heat.kit.abilities.attack;
  swing(heat, one, max + 2);
  const blows = heat.events.filter(({ type }) => type === 'enemy-hit').map(({ amount }) => amount);
  near(blows[0], damage * (1 + damagePct));
  near(blows[1], damage * (1 + damagePct + pct));
  near(blows.at(-1), damage * (1 + damagePct + pct * max), 'no hotter than that');
  swing(heat, other, 1);
  near(lost(other), damage * (1 + damagePct), 'someone else starts cold');

  const target = tank(0, 5);
  const smoulder = arena(upTo('mage', 'firestarter.smoulder'), [target]);
  swing(smoulder, target, 3);
  const struck = lost(target);
  smoulder.pass(6);
  near(lost(target) - struck, smoulder.kit.abilities.attack.burn.damage * 3, 'three burns');
});

test('Mage, Fire: Pyroclasm takes over key 5, as an explosion or a lance', () => {
  const pack = [foe(0, 5), foe(1, 5), foe(8, 5)];
  const blast = arena(upTo('mage', 'pyroclasm'), pack);
  assert.equal(blast.kit.abilities.signature.name, 'Pyroclasm');
  blast.use('signature', pack[0]);
  assert.ok(lost(pack[1]) > 0 && lost(pack[2]) === 0);
  const struck = lost(pack[1]);
  blast.pass(6);
  near(lost(pack[1]) - struck, blast.kit.abilities.signature.burn.damage, 'the burn');

  // Each falls on fire and sets off the next.
  const row = [0, 3, 6].map((x) => foe(x, 6, { hp: 30, maxHp: 100 }));
  const chain = arena(upTo('mage', 'pyroclasm.chain_reaction'), [...row, tank(0, 40)]);
  chain.use('signature', row[0]);
  chain.pass(0.1);
  assert.ok(row.every(({ dead }) => dead), 'one after the other');
  assert.equal(chain.count('chain-reaction'), 3);

  const [target, beside] = [tank(0, 9), tank(1, 9)];
  const lance = arena(upTo('mage', 'pyroclasm.fire_lance'), [target, beside]);
  assert.equal(lance.use('signature', target), 'used');
  assert.ok(lost(target) >= lance.kit.abilities.signature.damage && target.burnTimer > 0);
  assert.equal(lost(beside), 0, 'no explosion');
});

test('Mage, Fire: a wall across the way, a ring, or a last blaze', () => {
  // The wall runs from side to side in front of the hero.
  const crowd = [foe(0, 6), foe(3, 6), foe(0, 3), foe(8, 6)];
  const wall = arena(upTo('mage', 'flame_wall'), crowd);
  wall.use('skill1', crowd[0]);
  wall.pass(1);
  assert.ok(lost(crowd[0]) > 0 && lost(crowd[1]) > 0 && crowd[0].burnTimer > 0);
  assert.deepEqual([lost(crowd[2]), lost(crowd[3])], [0, 0]);

  const around = [tank(0, 2), tank(0, -2), tank(0, 9)];
  const ring = arena(upTo('mage', 'flame_wall.ring_of_fire'), around);
  ring.use('skill1');
  ring.pass(1.1);
  assert.deepEqual(around.map((enemy) => lost(enemy) > 0), [true, true, false]);

  const target = tank(0, 6);
  const blaze = arena(upTo('mage', 'flame_wall.final_blaze'), [target]);
  blaze.use('skill1', target);
  const { seconds, finale } = blaze.kit.abilities.skill1;
  blaze.pass(seconds - 0.2);
  const before = lost(target);
  blaze.pass(0.3);
  assert.ok(lost(target) - before >= finale.damage, 'it goes off at the end');
});

test('Mage, Fire: splashes that burn the floor, or jump from one to the next', () => {
  const pack = [tank(0, 5), tank(1, 5), tank(9, 5)];
  arena(upTo('mage', 'ember_splash'), pack).use('attack', pack[0]);
  assert.deepEqual(pack.map((enemy) => lost(enemy) > 0), [true, true, false]);

  const target = tank(0, 5);
  const scorched = arena(upTo('mage', 'ember_splash.scorched_ground'), [target]);
  scorched.use('attack', target);
  const struck = lost(target);
  const { damage, every, seconds } = scorched.kit.abilities.attack.scorch;
  scorched.pass(seconds + 0.2);
  near(lost(target) - struck, damage * Math.round(seconds / every), 'the floor burns');

  const chain = [tank(0, 5), tank(4, 5), tank(8, 5)];
  const spark = arena(upTo('mage', 'ember_splash.fire_bounce'), chain);
  spark.use('attack', chain[0]);
  assert.ok(chain.every((enemy) => lost(enemy) > 0), 'from one to the next');
  assert.equal(spark.events.find(({ type }) => type === 'bounced').path.length, 3);
});

test('Mage, Fire: meteors with key 5, one giant, or a steady rain', () => {
  const far = [tank(0, 6), tank(0, 14)];
  const shower = arena(upTo('mage', 'meteor_shower'), far);
  shower.use('signature', far[0]);
  shower.pass(6);
  assert.equal(shower.count('meteor-landed'), shower.kit.abilities.signature.meteors.count);
  assert.ok(far.every((enemy) => lost(enemy) > 0), 'they spread out');

  const target = tank(0, 6);
  const big = arena(upTo('mage', 'meteor_shower.the_big_one'), [target]);
  big.use('signature', target);
  big.pass(5);
  assert.equal(big.count('meteor-landed'), 1);
  assert.ok(lost(target) >= big.kit.abilities.signature.meteors.damage);

  const enemy = tank(0, 6);
  const rain = arena(upTo('mage', 'meteor_shower.endless_rain'), [enemy]);
  const { every } = rain.kit.abilities.attack.rain;
  swing(rain, enemy, every * 2);
  rain.pass(1);
  assert.equal(rain.count('meteor-landed'), 2, 'without key 5');
});

test('Mage, Frost: Shatter breaks the ice, or keeps it frozen', () => {
  const frozen = tank(0, 5, { frozenTimer: 3 });
  const plain = arena(upTo('mage', 'shatter'), [frozen]);
  plain.use('attack', frozen);
  near(lost(frozen), damageOf('mage', 'attack') * (1 + plain.kit.abilities.attack.vsFrozenPct));

  const ice = tank(0, 5, { frozenTimer: 3 });
  const breaker = arena(upTo('mage', 'shatter.break_the_ice'), [ice]);
  breaker.use('attack', ice);
  near(lost(ice), damageOf('mage', 'attack') * (1 + breaker.kit.abilities.attack.thaw.pct));
  assert.equal(ice.frozenTimer, 0, 'the ice is gone');

  const deep = tank(0, 5);
  const freeze = arena(upTo('mage', 'shatter.deep_freeze'), [deep]);
  freeze.use('interrupt', deep);
  const { freeze: { seconds } } = freeze.kit.abilities.interrupt;
  near(deep.frozenTimer, seconds * (1 + freeze.kit.passives.freezing.longerPct));
  const before = deep.frozenTimer;
  swing(freeze, deep, 1);
  assert.ok(deep.frozenTimer > before, 'every hit holds it longer');
});

test('Mage, Frost: a nova on key 5, thrown at someone, or from inside a block of ice', () => {
  const close = foe(0, 3, { pendingEnemyAttack: { label: 'GRAVE BOLT', interruptible: true } });
  const nova = arena(upTo('mage', 'glacial_nova'), [close]);
  assert.equal(nova.use('signature'), 'used');
  assert.ok(close.frozenTimer > 0 && close.pendingEnemyAttack === null && nova.state.playerBuffTimer > 0);

  const far = [tank(0, 8), tank(2, 8)];
  const bomb = arena(upTo('mage', 'glacial_nova.frost_bomb'), far);
  assert.equal(bomb.use('signature', far[0]), 'used');
  assert.ok(far.every((enemy) => enemy.frozenTimer > 0 && lost(enemy) > 0), 'where the enemies are');

  const enemy = tank(0, 3);
  const block = arena(upTo('mage', 'glacial_nova.ice_block'), [enemy], { playerHp: 20 });
  block.use('signature');
  const healed = block.state.playerHp;
  assert.ok(healed > 20);
  block.combat.hurt('hero', 50);
  assert.deepEqual([block.state.playerHp, block.combat.moveSpeedMult()], [healed, 0], 'nothing gets in, and nobody walks');
  assert.equal(lost(enemy), 0);
  block.pass(block.kit.abilities.signature.shell.seconds + 0.1);
  assert.ok(lost(enemy) > 0, 'and then it bursts');
});

test('Mage, Frost: a storm that freezes, or stays with the hero', () => {
  const pair = [tank(0, 6), tank(1.5, 6)];
  const storm = arena(upTo('mage', 'blizzard'), pair);
  storm.use('skill2', pair[0]);
  storm.pass(0.7);
  assert.ok(pair.every((enemy) => lost(enemy) > 0 && enemy.slowTimer > 0));

  const target = tank(0, 6);
  const white = arena(upTo('mage', 'blizzard.whiteout'), [target]);
  white.use('skill2', target);
  white.pass(0.6);
  assert.equal(target.frozenTimer, 0);
  white.pass(white.kit.abilities.skill2.chill.after);
  assert.ok(target.frozenTimer > 0 || white.events.some(({ status }) => status === 'frozen'), 'whoever stays freezes');

  const [here, there] = [tank(-6, 6), tank(6, 6)];
  const both = arena(upTo('mage', 'blizzard.whiteout'), [here, there]);
  for (const target of [here, there]) {
    both.state.actionCooldowns.skill2 = 0;
    both.use('skill2', target);
  }
  both.pass(both.kit.abilities.skill2.chill.after + 0.6);
  assert.ok([here, there].every(({ frozenTimer }) => frozenTimer > 0), 'a second storm elsewhere does not warm anyone up');

  const close = tank(0, 2);
  const eye = arena(upTo('mage', 'blizzard.eye_of_the_storm'), [close]);
  eye.use('skill2');
  eye.pass(1);
  const before = lost(close);
  assert.ok(before > 0);
  Object.assign(eye.hero, { x: 30, z: 30 });
  Object.assign(close, { x: 30, z: 32 });
  eye.pass(1);
  assert.ok(lost(close) > before, 'it came along');
});

test('Mage, Frost: a snap that spreads, holds one, or comes twice', () => {
  const group = [tank(0, 6), tank(1.5, 6), tank(9, 6)];
  arena(upTo('mage', 'cold_snap'), group).use('interrupt', group[0]);
  assert.deepEqual(group.map(({ frozenTimer }) => frozenTimer > 0), [true, true, false]);

  const pair = [tank(0, 6), tank(1.5, 6)];
  const prison = arena(upTo('mage', 'cold_snap.ice_prison'), pair);
  prison.use('interrupt', pair[0]);
  assert.ok(pair[0].frozenTimer > 10 && pair[0].exposePct > 0 && pair[1].frozenTimer === 0, 'only the one');

  const target = tank(0, 6);
  const quick = arena(upTo('mage', 'cold_snap.two_bolts'), [target]);
  const bolts = [];
  for (let cast = 0; cast < 3; cast += 1) {
    bolts.push([quick.use('interrupt', target), quick.combat.chargesLeft('interrupt')]);
    quick.pass(0.8);
  }
  assert.deepEqual(bolts, [['used', 1], ['used', 0], ['cooldown', 0]]);
});

test('Mage, Frost: whoever dies frozen bursts, freezes others, or feeds the hero', () => {
  const pair = [foe(0, 6, { hp: 1, frozenTimer: 9 }), tank(1.5, 6)];
  const burst = arena(upTo('mage', 'icy_death'), pair);
  burst.use('attack', pair[0]);
  assert.equal(lost(pair[1]), burst.kit.passives.icyDeath.damage);

  // One after the other bursts, and the room is cleared once.
  const row = [0, 1.5, 3].map((x) => foe(x, 6, { hp: 1, frozenTimer: 9 }));
  const chain = arena(upTo('mage', 'icy_death.cold_spreads'), row);
  chain.use('attack', row[0]);
  assert.ok(row.every(({ dead }) => dead));
  assert.equal(chain.count('room-cleared'), 1);
  // Also when someone who was called up is the last to burst.
  const called = [foe(0, 6, { hp: 1, frozenTimer: 9 }), foe(1.5, 6, { hp: 1, frozenTimer: 9, calledBy: 'somebody' })];
  const last = arena(upTo('mage', 'icy_death'), called);
  last.use('attack', called[0]);
  assert.equal(last.count('room-cleared'), 1);

  const spread = [foe(0, 6, { hp: 1, frozenTimer: 9 }), tank(1.5, 6)];
  arena(upTo('mage', 'icy_death.cold_spreads'), spread).use('attack', spread[0]);
  assert.ok(spread[1].frozenTimer > 0, 'the cold jumps over');

  const food = [foe(0, 6, { hp: 1, frozenTimer: 9 }), tank(0, 12)];
  const harvest = arena(upTo('mage', 'icy_death.cold_harvest'), food, { playerHp: 10 });
  harvest.state.actionCooldowns.guard = 9;
  harvest.use('attack', food[0]);
  assert.ok(harvest.state.playerHp > 10);
  near(harvest.state.actionCooldowns.guard, 9 - harvest.kit.passives.icyDeath.soonerSeconds);
});

test('Mage, Arcane: always ready sooner, and better for changing or for killing', () => {
  const slow = arena({ heroId: 'mage' }, []).combat.cooldownFor('guard');
  const calm = arena(upTo('mage', 'clear_mind'), []);
  near(calm.combat.cooldownFor('guard') * 10, slow * (1 - calm.kit.passives.cooldownPct) * 10);

  const target = tank(0, 5);
  const flow = arena(upTo('mage', 'clear_mind.flow'), [target]);
  swing(flow, target, 1);
  const first = lost(target);
  flow.use('interrupt', target);
  target.hp = target.maxHp;
  target.frozenTimer = 0;
  swing(flow, target, 1);
  assert.ok(lost(target) > first, 'something else in between');
  flow.pass(flow.kit.passives.flow.seconds + 0.1);
  assert.equal(flow.state.combat.flow, 0);

  const { kit } = arena(upTo('mage', 'clear_mind.second_wind'), []);
  const weak = Array.from({ length: kit.passives.secondWind.every }, (_, index) => foe(index, 5, { hp: 1 }));
  const wind = arena(upTo('mage', 'clear_mind.second_wind'), [...weak, tank(0, 20)]);
  Object.assign(wind.state.actionCooldowns, { guard: 9, heal: 4 });
  for (const enemy of weak) swing(wind, enemy, 1);
  assert.deepEqual([wind.state.actionCooldowns.guard, wind.state.actionCooldowns.heal], [0, 4], 'only the longest wait');
});

test('Mage, Arcane: a well that pulls, holds, or bursts harder in a crowd', () => {
  const ring = (more) => [tank(0, 5), ...Array.from({ length: more }, (_, index) => tank(3 * (index % 2 ? 1 : -1), 5 + index))];
  const pull = (choice, enemies) => {
    const fight = arena(choice, enemies);
    assert.equal(fight.use('signature', enemies[0]), 'used');
    return fight;
  };
  // Every mage starts with it.
  const plain = ring(2);
  const base = pull({ heroId: 'mage' }, plain);
  base.pass(1.1);
  assert.ok(Math.hypot(plain[1].x, plain[1].z - 5) < 2.9, 'dragged in');
  assert.equal(lost(plain[1]), 0);
  base.pass(0.3);
  near(lost(plain[1]), base.kit.abilities.signature.finale.damage);

  const held = ring(2);
  const hole = pull(upTo('mage', 'gravity_well.black_hole'), held);
  hole.pass(1.5);
  assert.ok(held[1].rootTimer > 0, 'nobody gets out');

  const [few, many] = [ring(0), ring(4)];
  for (const enemies of [few, many]) pull(upTo('mage', 'gravity_well.collapse'), enemies).pass(2);
  assert.ok(lost(many[0]) > lost(few[0]) * 1.5);
});

test('Mage, Arcane: gone in a blink, leaving an image that bursts or casts', () => {
  const close = tank(0, 2);
  const blink = arena(upTo('mage', 'blink'), [close]);
  blink.use('skill3');
  near(blink.hero.z, -blink.kit.abilities.skill3.distance, 'away from the enemy');
  const [image] = blink.state.companions;
  assert.deepEqual(blink.events.find(({ type }) => type === 'companion-up').at, { x: 0, z: 0 }, 'the image appears where the hero was');
  assert.ok(blink.combat.victimsFor(close).includes(image));
  blink.pass(blink.kit.abilities.skill3.image.seconds + 0.2);
  assert.equal(blink.state.companions.length, 0);
  assert.equal(lost(close), 0, 'an image does not fight');
  assert.ok(blink.count('companion-left') > 0);

  const crowd = tank(0, 1);
  const bang = arena(upTo('mage', 'blink.exploding_image'), [crowd]);
  bang.use('skill3');
  bang.combat.hurt(bang.state.companions[0], 9999);
  bang.pass(0.1);
  assert.equal(lost(crowd), bang.kit.abilities.skill3.image.burst.damage);

  const target = tank(0, 5);
  const mirror = arena(upTo('mage', 'blink.mirror_caster'), [target]);
  mirror.use('skill3');
  Object.assign(mirror.hero, { x: 0, z: 0 });
  swing(mirror, target, 1);
  const own = lost(target);
  mirror.pass(1);
  near(lost(target), own * (1 + mirror.kit.abilities.skill3.image.castPct), 'the image casts too');
});

test('Mage, Arcane: a Ward that bursts, remembers, or strikes back', () => {
  const close = tank(0, 2);
  const ward = arena(upTo('mage', 'unstable_ward'), [close]);
  ward.use('guard');
  ward.pass(ward.kit.abilities.guard.seconds - 0.1);
  assert.equal(lost(close), 0);
  ward.pass(0.3);
  assert.equal(lost(close), ward.kit.passives.wardBurst.damage);
  assert.ok(close.z > 4, 'thrown back');

  const target = tank(0, 2);
  const pain = arena(upTo('mage', 'unstable_ward.stored_pain'), [target]);
  pain.use('guard');
  for (let blow = 0; blow < 3; blow += 1) pain.combat.hurt('hero', 9);
  pain.pass(pain.kit.abilities.guard.seconds + 0.1);
  const { damage, perBlowPct } = pain.kit.passives.wardBurst;
  near(lost(target), damage * (1 + 3 * perBlowPct));

  const archer = tank(0, 12);
  const shell = arena(upTo('mage', 'unstable_ward.arcane_shell'), [archer]);
  shell.combat.hurt('hero', 5, { attacker: archer });
  assert.equal(lost(archer), 0, 'only behind the Ward');
  shell.use('guard');
  shell.combat.hurt('hero', 5, { attacker: archer });
  assert.equal(lost(archer), shell.kit.passives.riposte.damage);
});

test('Mage, Arcane: spells that echo, the big ones every time, or a whole double', () => {
  const dummy = tank(0, 5);
  const echo = arena(upTo('mage', 'echo'), [dummy]);
  for (let cast = 0; cast < echo.kit.passives.echo.every; cast += 1) {
    swing(echo, dummy, 1);
    echo.pass(2);
  }
  const hits = echo.events.filter(({ type }) => type === 'enemy-hit').map(({ amount }) => amount);
  assert.equal(hits.length, echo.kit.passives.echo.every + 1);
  assert.equal(hits.at(-1), hits.at(-2), 'the same spell again');

  const target = tank(0, 5);
  const big = arena(upTo('mage', 'echo.big_echo'), [target]);
  swing(big, target, 4);
  big.pass(1);
  assert.equal(big.count('enemy-hit'), 4, 'Fire does not echo');
  big.use('signature', target);
  big.pass(3);
  assert.equal(big.count('finale'), 2);

  const enemy = tank(0, 5);
  const double = arena(upTo('mage', 'echo.your_double'), [enemy]);
  double.use('signature', enemy);
  const [copy] = double.state.companions;
  assert.equal(copy.kind, 'double');
  double.pass(3);
  double.combat.hurt(copy, 9999);
  assert.ok(isActive(copy) && !double.combat.victimsFor(enemy).includes(copy), 'nobody can hurt it');
  swing(double, enemy, 1);
  double.pass(1);
  const [own, again] = double.events.filter(({ type }) => type === 'enemy-hit').slice(-2).map(({ amount }) => amount);
  near(again, own * double.kit.passives.double.pct);
  double.state.actionCooldowns.signature = 0;
  double.use('signature', enemy);
  assert.equal(double.state.companions.length, 1, 'only one at a time');
});

// --- Knight ------------------------------------------------------------------

test('Knight, Blade: swings that cut more people, all of them, or bleed', () => {
  const pack = [tank(0, 2), tank(1, 2), tank(-1, 2), tank(0, 3.2), tank(9, 9)];
  arena(upTo('knight', 'cleaving_edge'), pack).use('attack', pack[0]);
  assert.equal(pack.filter((enemy) => lost(enemy) > 0).length, 3, 'the target and two more');

  const around = [tank(0, 2), tank(0, -3)];
  const third = arena(upTo('knight', 'cleaving_edge.third_strike'), around);
  swing(third, around[0], 2);
  assert.equal(lost(around[1]), 0);
  swing(third, around[0], 1);
  near(lost(around[1]), third.kit.abilities.attack.damage * third.kit.abilities.attack.flourish.pct);

  const target = tank(0, 2);
  const cuts = arena(upTo('knight', 'cleaving_edge.bleeding_cuts'), [target]);
  swing(cuts, target, 1);
  const cut = lost(target);
  cuts.pass(5);
  near(lost(target) - cut, cuts.kit.abilities.attack.bleed.damage);
});

test('Knight, Blade: a dash through everyone, again after a kill, or a duel', () => {
  const row = [tank(0, 5), tank(0.8, 3), tank(3.5, 3), tank(0, 12)];
  const rush = arena(upTo('knight', 'blade_rush'), row);
  rush.use('skill1', row[0]);
  assert.deepEqual(row.map((enemy) => lost(enemy) > 0), [true, true, false, false]);
  near(rush.hero.z * 10, 74, 'the hero ends behind the target');

  const weak = [foe(0, 5, { hp: 1 }), tank(0, 12)];
  const again = arena(upTo('knight', 'blade_rush.again'), weak);
  again.use('skill1', weak[0]);
  assert.equal(again.state.actionCooldowns.skill1, 0, 'ready at once');
  again.use('skill1', weak[1]);
  assert.ok(again.state.actionCooldowns.skill1 > 0, 'nobody died');

  const target = tank(0, 2);
  const duel = arena(upTo('knight', 'blade_rush.duel'), [target]);
  duel.use('skill1', target);
  duel.pass(2);
  const { damage, flurry } = duel.kit.abilities.skill1;
  assert.equal(lost(target), damage * flurry.count);
});

test('Knight, Blade: harder on whoever stands alone, wears armor, or is unhurt', () => {
  const alone = tank(0, 2);
  const crushing = arena(upTo('knight', 'crushing_blow'), [alone]);
  crushing.use('attack', alone);
  near(lost(alone), damageOf('knight', 'attack') * (1 + crushing.kit.abilities.attack.vsIsolatedPct));
  const crowded = [tank(0, 2), tank(1, 2)];
  arena(upTo('knight', 'crushing_blow'), crowded).use('attack', crowded[0]);
  assert.equal(lost(crowded[0]), damageOf('knight', 'attack'));

  const pair = [tank(0, 2), tank(1, 2)];
  const armor = arena(upTo('knight', 'crushing_blow.armor_breaker'), pair);
  const { pct, max } = armor.kit.abilities.attack.expose;
  swing(armor, pair[0], Math.round(max / pct) + 3);
  near(pair[0].exposePct * 100, max * 100, 'it adds up, to a point');

  const fresh = [tank(0, 2), tank(1, 2)];
  const slayer = arena(upTo('knight', 'crushing_blow.giant_slayer'), fresh);
  swing(slayer, fresh[0], 1);
  near(lost(fresh[0]), slayer.kit.abilities.attack.damage * (1 + slayer.kit.abilities.attack.vsHealthyPct));
});

test('Knight, Blade: a whirlwind that goes on, drags people in, or throws blades', () => {
  const close = tank(0, 3);
  const storm = arena(upTo('knight', 'endless_whirlwind'), [close]);
  storm.use('signature');
  const once = lost(close);
  storm.hero.x = 1;
  const { spin } = storm.kit.abilities.signature;
  storm.pass(spin.seconds + 0.5);
  assert.equal(lost(close), once + (spin.seconds / spin.every) * Math.round(spin.damage), 'wherever the hero goes');
  assert.deepEqual(storm.state.combat.zones, []);

  const far = tank(0, 6.5);
  const vortex = arena(upTo('knight', 'endless_whirlwind.vortex'), [far]);
  vortex.use('signature');
  vortex.pass(3);
  assert.ok(far.z < 4 && lost(far) > 0, 'dragged in');

  const ring = Array.from({ length: 12 }, (_, index) => tank(Math.sin(index) * 7, Math.cos(index) * 7));
  const steel = arena(upTo('knight', 'endless_whirlwind.steel_storm'), ring);
  steel.use('signature');
  steel.pass(4);
  assert.ok(ring.filter((enemy) => lost(enemy) > 0).length > 6, 'blades fly far');
});

test('Knight, Shield: tougher, and calm or thick-blooded', () => {
  const { maxHp } = heroes.roster.knight;
  const iron = arena({ heroId: 'knight' }, [], { playerHp: 100 });
  iron.learn('iron_skin');
  const tough = Math.round(maxHp * (1 + iron.kit.passives.maxHpPct));
  assert.deepEqual([iron.state.playerHp, iron.state.playerMaxHp], [100 + tough - maxHp, tough]);
  iron.learn();
  assert.deepEqual([iron.state.playerHp, iron.state.playerMaxHp], [100, maxHp], 'taking it back must not heal');

  const stance = arena(upTo('knight', 'iron_skin.stone_stance'), []);
  const hurt = () => {
    const before = stance.state.playerHp;
    stance.combat.hurt('hero', 40);
    return before - stance.state.playerHp;
  };
  const { pct, after } = stance.kit.passives.stoneStance;
  assert.equal(hurt(), 40);
  stance.pass(after + 0.2);
  near(hurt(), 40 * (1 - pct), 'standing still');
  stance.hero.x += 3;
  stance.pass(0.05);
  assert.equal(hurt(), 40, 'one step and it is gone');

  const blood = arena(upTo('knight', 'iron_skin.thick_blood'), [], { playerHp: 20 });
  blood.pass(5);
  assert.ok(blood.state.playerHp > 20 + blood.state.playerMaxHp * blood.kit.passives.regenPct * 5, 'faster when badly hurt');
});

test('Knight, Shield: a wall that draws every blow, pays it back, or lets nothing through', () => {
  const attacker = tank(0, 2);
  const wall = arena(upTo('knight', 'shield_wall'), [attacker]);
  wall.state.companions.push({ kind: 'wolf', down: false });
  wall.use('skill2');
  assert.deepEqual(wall.combat.victimsFor(attacker), ['hero']);
  wall.state.companions.pop();
  wall.combat.hurt('hero', 50, { attacker });
  near(wall.state.playerMaxHp - wall.state.playerHp, 50 * wall.kit.abilities.skill2.damageTakenMult);
  wall.use('attack', attacker);
  const { attack, skill2 } = wall.kit.abilities;
  near(lost(attacker), attack.damage * (1 + attack.damagePct + skill2.damagePct));

  const target = tank(0, 3);
  const pay = arena(upTo('knight', 'shield_wall.payback'), [target]);
  pay.use('skill2');
  pay.combat.hurt('hero', 100);
  pay.pass(pay.kit.abilities.skill2.seconds + 0.1);
  const { payback, damageTakenMult } = pay.kit.abilities.skill2;
  near(lost(target), payback.damage + (100 - Math.round(100 * damageTakenMult)) * payback.pct);

  const [far, boss] = [tank(0, 8), tank(0, -8, { boss: true })];
  const fort = arena(upTo('knight', 'shield_wall.fortress'), [far, boss]);
  fort.use('skill2');
  fort.combat.hurt('hero', 999);
  assert.deepEqual([fort.state.playerHp, fort.combat.moveSpeedMult()], [fort.state.playerMaxHp, 0]);
  fort.pass(2);
  assert.ok(far.z < 3, 'dragged to the hero');
  assert.equal(boss.z, -8, 'too heavy');
  fort.pass(fort.kit.abilities.skill2.seconds);
  assert.equal(fort.combat.moveSpeedMult(), 1);
});

test('Knight, Shield: striking back on guard, at any time, or hard enough to stun', () => {
  const attacker = tank(0, 2);
  const riposte = arena(upTo('knight', 'riposte'), [attacker]);
  riposte.combat.hurt('hero', 5, { attacker });
  assert.equal(lost(attacker), 0);
  riposte.use('guard');
  riposte.combat.hurt('hero', 5, { attacker });
  assert.equal(lost(attacker), riposte.kit.passives.riposte.damage);

  const enemy = tank(0, 2);
  const always = arena(upTo('knight', 'riposte.always_ready'), [enemy]);
  always.combat.hurt('hero', 5, { attacker: enemy });
  near(lost(enemy), always.kit.passives.riposte.damage * always.kit.passives.riposte.alwaysPct);

  const target = tank(0, 2);
  const stun = arena(upTo('knight', 'riposte.stunning_riposte'), [target]);
  stun.use('guard');
  stun.combat.hurt('hero', 5, { attacker: target });
  assert.equal(target.stunTimer, stun.kit.passives.riposte.stun.seconds);
});

test('Knight, Shield: once per room, refusing to fall', () => {
  const attacker = () => tank(0, 2);
  for (const entry of ['last_stand', 'last_stand.rise_in_light', 'last_stand.berserk_guard']) {
    const enemy = attacker();
    const stand = arena(upTo('knight', entry), [enemy]);
    const { lastStand } = stand.kit.passives;
    stand.combat.hurt('hero', 9999, { attacker: enemy });
    assert.equal(stand.state.playerHp, Math.round(stand.state.playerMaxHp * lastStand.hpPct), entry);
    assert.equal(stand.state.playerBuffTimer, lastStand.seconds);
    assert.equal(enemy.stunTimer > 0, Boolean(lastStand.burst));
    assert.equal(stand.state.combat.fury, lastStand.furyPct ?? 0);
    stand.pass(6);
    stand.combat.hurt('hero', 9999);
    assert.equal(stand.count('hero-down'), 1, 'once per room');
  }
  const rage = arena(upTo('knight', 'last_stand.berserk_guard'), [foe(0, 2, { hp: 1 })]);
  rage.state.combat.fury = 1;
  rage.use('attack', rage.combat.pickTarget('attack'));
  assert.equal(rage.state.combat.fury, 0, 'over with the room');
});

test('Knight, Banner: kills that heal, make stronger, or become a shield', () => {
  const pack = () => [foe(0, 2, { hp: 1 }), foe(0, 2.2, { hp: 1 }), tank(9, 9)];
  const march = arena(upTo('knight', 'executioners_march'), pack(), { playerHp: 50 });
  march.use('attack', march.combat.pickTarget('attack'));
  near(march.state.playerHp, 50 + march.state.playerMaxHp * march.kit.passives.killSurge.healPct);
  near(march.combat.moveSpeedMult() * 100, 100 * (1 + march.kit.passives.killSurge.speedPct));

  const hunter = arena(upTo('knight', 'executioners_march.trophy_hunter'), [...pack(), tank(0, 2.5)], { level: 1 });
  swing(hunter, hunter.combat.pickTarget('attack'), 1);
  assert.equal(hunter.state.combat.trophies, 1);

  const feast = arena(upTo('knight', 'executioners_march.feast'), pack());
  feast.use('attack', feast.combat.pickTarget('attack'));
  const { barrier } = feast.state.combat;
  assert.ok(barrier > 0, 'nobody was hurt, so it becomes a shield');
  const { playerHp } = feast.state;
  feast.combat.hurt('hero', 5);
  assert.deepEqual([feast.state.playerHp, feast.state.combat.barrier], [playerHp, barrier - 5]);
});

test('Knight, Banner: a place to fight, better the longer, or carried along', () => {
  const target = tank(0, 2);
  const banner = arena(upTo('knight', 'war_banner'), [target], { playerHp: 40 });
  const plain = damageOf('knight', 'attack');
  banner.use('skill3');
  assert.equal(lost(target), 0, 'the banner itself hurts nobody yet');
  banner.use('attack', target);
  near(lost(target), plain * (1 + banner.kit.abilities.skill3.empowerPct));
  banner.pass(2);
  assert.ok(banner.state.playerHp > 40);
  Object.assign(banner.hero, { x: 20 });
  Object.assign(target, { x: 20, hp: target.maxHp });
  swing(banner, target, 1);
  assert.equal(lost(target), plain, 'out of its light');

  const enemy = tank(0, 2);
  const line = arena(upTo('knight', 'war_banner.hold_the_line'), [enemy]);
  line.use('skill3');
  line.pass(3.1);
  swing(line, enemy, 1);
  const { empowerPct, gathering } = line.kit.abilities.skill3;
  near(lost(enemy), line.kit.abilities.attack.damage * (1 + empowerPct + 3 * gathering.pct));

  const other = tank(20, 2);
  const bearer = arena(upTo('knight', 'war_banner.banner_bearer'), [other]);
  bearer.use('skill3');
  bearer.hero.x = 20;
  bearer.pass(0.1);
  swing(bearer, other, 1);
  near(lost(other), bearer.kit.abilities.attack.damage * (1 + bearer.kit.abilities.skill3.empowerPct), 'wherever the hero goes');
});

test('Knight, Banner: a quicker bash, a shield that bounces, or an opening', () => {
  assert.ok(arena(upTo('knight', 'quick_bash'), []).combat.cooldownFor('interrupt') < heroes.roster.knight.abilities.interrupt.cooldown);

  const row = [tank(0, 8), tank(3, 8), tank(6, 8), tank(9, 8)];
  const thrown = arena(upTo('knight', 'quick_bash.shield_throw'), row);
  assert.equal(thrown.use('interrupt', row[0]), 'used', 'from afar');
  assert.deepEqual(row.map(({ stunTimer }) => stunTimer > 0), [true, true, true, false]);
  assert.ok(!thrown.kit.abilities.interrupt.rush, 'the hero stays where they are');

  const target = tank(0, 2);
  const opening = arena(upTo('knight', 'quick_bash.opening'), [target]);
  opening.use('interrupt', target);
  const bash = lost(target);
  swing(opening, target, 1);
  near(lost(target) - bash, opening.kit.abilities.attack.damage * (1 + opening.kit.abilities.interrupt.expose.pct));
});

test('Knight, Banner: a pillar of light, one after the other, or a hammer from above', () => {
  const around = [tank(0, 3), tank(0, 12)];
  const dawn = arena(upTo('knight', 'hammer_of_dawn'), around);
  dawn.use('skill3');
  assert.ok(lost(around[0]) >= dawn.kit.abilities.skill3.impact.damage && around[0].stunTimer > 0);
  assert.equal(lost(around[1]), 0);
  assert.equal(dawn.count('zone'), 1);

  const target = tank(0, 3);
  const judgment = arena(upTo('knight', 'hammer_of_dawn.judgment_day'), [target]);
  judgment.use('skill3');
  judgment.pass(judgment.kit.abilities.skill3.impact.again * 2 + 0.2);
  assert.equal(judgment.count('impact'), 3);

  const far = tank(0, 12);
  const hammer = arena(upTo('knight', 'hammer_of_dawn.thrown_hammer'), [far]);
  hammer.use('skill3');
  assert.ok(lost(far) >= hammer.kit.abilities.skill3.impact.damage, 'wherever it is');
});

// --- Berserker ---------------------------------------------------------------

// The first `level` levels of a few skills, in this order. One skill of a style is
// enough to fight with it, and some tests want nothing else in the way.
const berserker = (...entries) => {
  assert.deepEqual(normalizeLearned(heroes.roster.berserker, entries), entries, 'nothing that cannot be learned');
  return { heroId: 'berserker', learned: entries };
};
// For numbers that are rounded more than once.
const about = (value, wanted, message) => assert.ok(Math.abs(value / wanted - 1) < 0.06, `${message ?? 'got'} ${value} instead of ${wanted}`);
const block = (entry, ...learned) => learnBlock(heroes.roster.berserker, { learned, points: 99 }, entry);
const movesOf = (fight) => fight.events.filter(({ type }) => type === 'released').map(({ ability }) => ability.id);
const three = (id, version) => [id, id, `${id}.${version}`];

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
