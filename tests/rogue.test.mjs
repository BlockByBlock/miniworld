// The Rogue: what all three ways share, the Blade Dancer, and the Shadow. The Assassin
// has tests/assassin.test.mjs.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { MOST_DRAFTS } from '../src/game/gear.js';
import {
  arena, foe, heroes, lost, upTo,
} from './support/arena.mjs';

// Damage is always a whole number.
const about = (actual, expected, message) => assert.ok(Math.abs(actual - expected) <= (expected > 5 ? 0.51 : 0.05), `${message ?? 'it'}: ${actual} instead of ${expected}`);
const tank = (x, z, fields = {}) => foe(x, z, { hp: 1e6, maxHp: 1e6, awake: true, ...fields });
const plain = { heroId: 'rogue', learned: [] };
const moveOf = (fight, id) => fight.kit.chain.find((move) => move.id === id);

// Presses key 1, as soon as it is ready. Returns what the target lost.
function press(fight, target) {
  const before = lost(target);
  fight.state.actionCooldowns.attack = 0;
  assert.equal(fight.use('attack', target), 'used');
  return lost(target) - before;
}
// Two cuts and the third hit. Returns what the third one took at once.
function third(fight, target) {
  while (fight.combat.abilityFor('attack').id !== fight.kit.chain.at(-1).id) press(fight, target);
  return press(fight, target);
}
const entryOf = (version) => {
  const skill = heroes.roster.rogue.tree.flatMap(({ skills }) => skills).find(({ versions }) => versions.some(({ id }) => id === version));
  return `${skill.id}.${version}`;
};
const having = (entry) => upTo('rogue', /[.]/.test(entry) || heroes.roster.rogue.tree.some(({ skills }) => skills.some(({ id }) => id === entry)) ? entry : entryOf(entry));
// What a hero knows whose way is that of the first skill, and who has this one as well.
const onPath = (first, ...others) => ({ heroId: 'rogue', learned: [first, ...others] });

// --- what all of them share -------------------------------------------------------------

test('Cheap Steal gets behind whoever is biggest, stuns them, and breaks a cast', () => {
  const [near, big] = [tank(0, 2, { maxHp: 1e5, hp: 1e5 }), tank(0, 8, { boss: true, tough: true })];
  const fight = arena(plain, [near, big]);
  const { interrupt } = fight.kit.abilities;
  assert.equal(fight.combat.pickTarget('interrupt'), big);
  assert.equal(fight.use('interrupt', big), 'used');
  assert.ok(fight.hero.z > big.z, 'on the far side');
  assert.ok(Math.cos(fight.hero.turn) < -0.99, 'and looking at them');
  assert.deepEqual([lost(big), lost(near)], [interrupt.wardenDamage, 0]);
  about(big.stunTimer, interrupt.stun.warden);

  // Whoever casts comes first.
  const caster = tank(3, 5, { pendingEnemyAttack: { interruptible: true, remaining: 1 } });
  const other = arena(plain, [tank(0, 2, { boss: true }), caster]);
  assert.equal(other.combat.pickTarget('interrupt'), caster);
});

test('Cheap Steal takes a draft now and then, from anybody but straw', () => {
  const steal = (target, times, drafts = 0) => {
    const fight = arena(plain, [target], { drafts });
    for (let count = 0; count < times; count += 1) {
      fight.state.actionCooldowns.interrupt = 0;
      assert.equal(fight.use('interrupt', target), 'used');
      if (fight.state.drafts === MOST_DRAFTS && drafts < MOST_DRAFTS) fight.state.drafts = 0;
    }
    return fight;
  };
  const fight = steal(tank(0, 2), 400);
  const { draftChance } = fight.kit.abilities.interrupt;
  const stolen = fight.count('draft-stolen');
  assert.ok(Math.abs(stolen / 400 - draftChance) < 0.04, `${stolen} of 400`);
  const full = steal(tank(0, 2), 20, MOST_DRAFTS);
  assert.deepEqual([full.state.drafts, full.count('draft-stolen')], [MOST_DRAFTS, 0], 'no more than the bag holds');
  assert.equal(steal(tank(0, 2, { isPracticeDummy: true }), 20).state.drafts, 0);
});

test('Nightshade poisons a fan and leaves a mist, and bursts from whoever was just stunned', () => {
  const [front, side, back] = [tank(0, 5), tank(3, 5), tank(0, -4)];
  const fight = arena(plain, [front, side, back]);
  const { signature } = fight.kit.abilities;
  assert.equal(fight.use('signature', front), 'used');
  assert.deepEqual([front, side, back].map(lost), [signature.damage, signature.damage, 0]);
  const at = lost(side);
  back.x = side.x; back.z = 30; side.x = 30;
  fight.pass(signature.poison.seconds + 0.2);
  about(Math.round(lost(side) - at), signature.poison.damage, 'the poison alone');
  assert.ok(lost(front) > lost(side), 'and the mist for whoever stays in it');

  const [stunned, beside, far] = [tank(0, 6), tank(2, 9), tank(0, -4)];
  const show = arena(plain, [far, stunned, beside]);
  show.use('interrupt', stunned);
  const before = lost(stunned);
  assert.equal(show.combat.pickTarget('signature'), stunned);
  show.use('signature', stunned);
  assert.deepEqual([lost(stunned) - before, lost(beside), lost(far)], [signature.burst.damage, signature.burst.damage, 0]);
  // Only once, and only right after it.
  show.state.actionCooldowns.signature = 0;
  show.use('signature', stunned);
  assert.equal(show.events.filter(({ type, isBurst }) => type === 'nightshade' && isBurst).length, 1);
});

test('without a skill a Rogue cuts twice and stabs', () => {
  const target = tank(0, 2);
  const fight = arena(plain, [target]);
  assert.deepEqual(fight.kit.chain.map(({ id }) => id), ['cut1', 'cut2', 'stab']);
  assert.deepEqual([1, 2, 3, 4].map(() => press(fight, target)), [13, 13, 24, 13]);
});

// --- Blade Dancer -----------------------------------------------------------------------

test('Rising Spin: everyone around, and the one it was for hangs in the air', () => {
  const [target, beside, far] = [tank(0, 4), tank(2, 5), tank(0, -6)];
  const fight = arena(having('feint'), [target, beside, far]);
  fight.state.combat.step = 2;
  const { spin } = Object.fromEntries(fight.kit.chain.map((move) => [move.id, move]));
  assert.equal(third(fight, target), spin.damage);
  assert.deepEqual([lost(beside), lost(far)], [spin.damage, 0]);
  assert.ok(fight.hero.z > 2 && fight.hero.z < 4, 'the hero leaps there');
  about(target.stunTimer, spin.lifts.seconds);
  assert.equal(beside.stunTimer, 0);
  // Out of reach from the leap to the landing, and no longer.
  const { playerHp } = fight.state;
  const isHurt = () => {
    fight.state.playerHp = playerHp;
    fight.combat.hurt('hero', 10, { attacker: beside });
    return fight.state.playerHp < playerHp;
  };
  assert.equal(isHurt(), false);
  fight.pass(0.5);
  assert.equal(isHurt(), true);
  Object.assign(fight.state.combat, { step: 2 });
  fight.state.actionCooldowns.attack = 0;
  fight.combat.begin('attack');
  assert.equal(isHurt(), false, 'already on the way');
  fight.pass(1);
  assert.equal(isHurt(), true, 'even if nothing came of it');
  const king = tank(0, 2, { boss: true });
  const against = arena(having('feint'), [king]);
  third(against, king);
  assert.equal(king.stunTimer, 0, 'nobody lifts a boss');
});

test('Throw Down: the one in the air comes down on somebody else', () => {
  const [target, other] = [tank(0, 2), tank(0, 8)];
  target.z = 2; other.z = 5.9;
  const fight = arena(having('throw_down'), [target, other]);
  const { throwDown } = fight.kit.passives;
  third(fight, target);
  const before = [lost(target), lost(other)];
  fight.pass(0.5);
  about(target.z, other.z, 'it lies where the other stands');
  assert.deepEqual([lost(target) - before[0], lost(other) - before[1]], [throwDown.damage, throwDown.damage]);
  const stuns = arena(having('hard_landing'), [tank(0, 2)]);
  const only = stuns.combat.pickTarget('attack');
  third(stuns, only);
  stuns.pass(0.5);
  assert.ok(only.stunTimer > 0.7);
});

test('Light Feet: now and then the next hit is a third hit again, whoever leads', () => {
  for (const learned of [['light_feet'], ['terror', 'terror', 'light_feet'], ['dagger_booster', 'dagger_booster', 'light_feet']]) {
    const target = tank(0, 2);
    const fight = arena({ heroId: 'rogue', learned }, [target]);
    const last = fight.kit.chain.at(-1).id;
    let [thirds, twice] = [0, 0];
    for (let blow = 0; blow < 300; blow += 1) {
      const isThird = fight.combat.abilityFor('attack').id === last;
      press(fight, target);
      const isNext = fight.combat.abilityFor('attack').id === last;
      if (!isThird) continue;
      thirds += 1;
      twice += isNext;
    }
    assert.ok(Math.abs(twice / thirds - fight.kit.passives.lightFeet.chance) < 0.08, `${learned[0]}: ${twice} of ${thirds}`);
    assert.equal(fight.count('third-again'), twice);
  }
  // Whoever was hit stumbles, and a spin that comes by itself counts for nothing.
  const target = tank(0, 2, { boss: true });
  const fight = arena(having('trip_up'), [target]);
  for (let blow = 0; blow < 40 && !fight.count('third-again'); blow += 1) {
    target.stunTimer = 0;
    press(fight, target);
  }
  assert.equal(fight.count('third-again'), 1);
  assert.ok(target.stunTimer > 0);
});

test('Feint: now and then a heavy blow is half as bad, or nothing at all', () => {
  const [king, small] = [tank(0, 2, { boss: true }), tank(1, 2)];
  const fight = arena(having('feint'), [king, small]);
  const { feint } = fight.kit.passives;
  const hurt = (info) => { const { playerHp } = fight.state; fight.combat.hurt('hero', 20, info); return playerHp - fight.state.playerHp; };
  assert.equal(hurt({ attacker: small }), 20);
  assert.equal(hurt({ attacker: king }), 20 * (1 - feint.pct));
  assert.equal(hurt({ attacker: king }), 20);
  fight.pass(feint.every);
  assert.equal(hurt({ attacker: small, isMark: true }), 20 * (1 - feint.pct));
  const none = arena(having('perfect_feint'), [king]);
  none.combat.hurt('hero', 20, { attacker: king });
  assert.equal(none.state.playerHp, none.state.playerMaxHp);
});

test('Lotus: it stands where the hero took off, poisons, and its petals fly when it is over', () => {
  const target = tank(0, 3);
  const fight = arena(having('petal_storm'), [target]);
  third(fight, target);
  const flower = fight.state.companions.find(({ kind }) => kind === 'lotusFlower');
  assert.ok(flower && flower.taunts !== 0);
  assert.deepEqual([flower.x, flower.z], [0, 0]);
  target.x = 1; target.z = 1;
  fight.combat.hurt(flower, 5, { attacker: target });
  assert.equal(fight.count('poisoned'), 1);
  const { lotus } = fight.kit.passives;
  fight.hero.z = 40;
  fight.pass(lotus.seconds + 0.2);
  assert.equal(fight.count('petals'), 1);
  third(fight, Object.assign(target, { x: 0, z: 42 }));
  assert.equal(fight.state.companions.filter(({ kind, down }) => kind === 'lotusFlower' && !down).length, 0, 'not again so soon');
});

test('Blade Waltz: from one to the next, and nothing can hurt the hero', () => {
  const pair = [tank(0, 3), tank(3, 3)];
  const fight = arena(having('last_turn'), pair);
  const { skill1 } = fight.kit.abilities;
  assert.equal(fight.use('skill1', pair[0]), 'used');
  fight.pass(skill1.every);
  fight.combat.hurt('hero', 50, { attacker: pair[0] });
  assert.equal(fight.state.playerHp, fight.state.playerMaxHp);
  fight.pass(skill1.every * skill1.count);
  assert.equal(fight.count('waltz-leap'), skill1.count);
  for (const one of pair) about(lost(one), skill1.damage * skill1.count / 2 + skill1.finale.damage);
  fight.combat.hurt('hero', 10, { attacker: pair[0] });
  assert.equal(fight.state.playerHp, fight.state.playerMaxHp - 10);
  const king = tank(0, 3, { boss: true });
  const duel = arena(having('blade_waltz'), [king]);
  duel.use('skill1', king);
  duel.pass(3);
  const waltz = duel.kit.abilities.skill1;
  about(lost(king), waltz.wardenDamage * waltz.count);
});

test('Crescendo: more crescents, the more there are to cut', () => {
  const crescents = (crowd) => {
    const enemies = Array.from({ length: crowd }, (_, index) => tank(index * 0.2, 2));
    const fight = arena(having('crescendo'), enemies);
    for (let blow = 0; blow < 100; blow += 1) press(fight, enemies[0]);
    return fight.count('crescent');
  };
  const [alone, many] = [crescents(1), crescents(7)];
  assert.ok(alone >= 8 && alone <= 12, `${alone}`);
  assert.ok(many >= 36 && many <= 44, `${many}`);
});

test('Encore: about a third of the spins bring another, for somebody else, and never endlessly', () => {
  const pair = [tank(0, 3), tank(3, 3)];
  const fight = arena(having('rising_star'), pair);
  const { encore } = fight.kit.passives;
  for (let round = 0; round < 200; round += 1) {
    third(fight, pair[0]);
    fight.pass(2);
  }
  const spins = fight.events.filter(({ type }) => type === 'rising-spin');
  const again = spins.filter(({ nth }) => nth > 0);
  assert.ok(Math.abs(again.length / spins.length - encore.chance) < 0.08, `${again.length} of ${spins.length}`);
  assert.ok(spins.every(({ nth }) => nth <= encore.most) && spins.some(({ nth }) => nth >= 2), 'chains do happen');
  for (const [index, { nth, target }] of spins.entries()) if (nth > 0) assert.notEqual(target, spins[index - 1].target);
});

test('Grand Finale: harder and tougher against one alone', () => {
  const damage = (enemies) => press(arena(having('grand_finale'), enemies), enemies[0]);
  const { pct } = arena(having('grand_finale'), []).kit.passives.grandFinale;
  about(damage([tank(0, 2)]) / damage([tank(0, 2), tank(3, 2)]), 1 + pct);
});

test('Troupe: the twin spins with every third blow, and leaves again', () => {
  const target = tank(0, 2);
  const fight = arena(having('long_run'), [target]);
  for (let round = 0; round < 6 && !fight.count('troupe'); round += 1) third(fight, target);
  const twin = fight.state.companions.find(({ kind }) => kind === 'dancingTwin');
  assert.ok(twin);
  fight.pass(6);
  assert.ok(fight.count('companion-spins') >= 2);
  assert.equal(fight.combat.canBeStruck?.(twin) ?? true, true);
  fight.pass(6);
  assert.equal(fight.state.companions.filter(({ kind, down }) => kind === 'dancingTwin' && !down).length, 0);
});

// --- Shadow -----------------------------------------------------------------------------

test('Backstab: behind the enemy at once, from a few metres away', () => {
  const target = tank(0, 5);
  const fight = arena(having('grudge'), [target]);
  fight.state.combat.step = 2;
  assert.equal(third(fight, target), moveOf(fight, 'backstab').damage);
  assert.ok(fight.hero.z > 5);
});

test('Stolen Shadow: one of each enemy, never of a boss, and nobody goes for it', () => {
  const pair = [tank(0, 2), tank(1, 2)];
  const fight = arena(having('master_thief'), pair);
  for (let blow = 0; blow < 20; blow += 1) press(fight, pair[blow % 2]);
  const copies = fight.state.companions.filter(({ kind, down }) => kind === 'shade' && !down);
  assert.deepEqual(copies.map(({ from }) => from).sort(), pair.map(({ id }) => id).sort());
  const king = tank(0, 2, { boss: true });
  const duel = arena(having('master_thief'), [king]);
  for (let blow = 0; blow < 20; blow += 1) press(duel, king);
  assert.equal(duel.state.companions.length, 0);
  assert.ok(duel.state.combat.shadows >= 5 && duel.state.combat.shadows <= 10);
});

test('Terror: whoever is scared takes more and attacks more slowly, on every way', () => {
  for (const learned of [['terror'], ['feint', 'feint', 'terror'], ['dagger_booster', 'dagger_booster', 'terror']]) {
    const target = tank(0, 2, { boss: true });
    const fight = arena({ heroId: 'rogue', learned }, [target]);
    const first = press(fight, target);
    third(fight, target);
    fight.pass(1);
    assert.ok(target.fearTimer > 0, learned[0]);
    const { pct, seconds } = fight.kit.passives.terror;
    fight.state.combat.step = 0;
    about(press(fight, target) / first, 1 + pct, learned[0]);
    fight.pass(seconds);
    assert.equal(target.fearTimer, 0);
  }
});

test('Grudge: a kill hurts whoever is near', () => {
  const [weak, near, far] = [foe(0, 2, { hp: 1, awake: true }), tank(1, 2), tank(9, 2)];
  const fight = arena(having('grudge'), [weak, near, far]);
  press(fight, weak);
  const { grudge } = fight.kit.passives;
  about(lost(near), grudge.damage * grudge.killTimes);
  assert.equal(lost(far), 0);
});

test('Vanish: who is hurt badly is gone, and comes back with a harder stab', () => {
  const target = tank(0, 2, { boss: true });
  const fight = arena(having('vanish'), [target]);
  const normal = moveOf(fight, 'backstab').wardenDamage;
  const { vanish } = fight.kit.passives;
  fight.combat.hurt('hero', fight.state.playerMaxHp * vanish.share + 1, { attacker: target });
  assert.equal(fight.count('vanished'), 1);
  const { playerHp } = fight.state;
  fight.combat.hurt('hero', 30, { attacker: target });
  assert.equal(fight.state.playerHp, playerHp, 'nobody finds the hero');
  fight.combat.hurt('hero', 5, { attacker: target, isMark: true });
  assert.equal(fight.state.playerHp, playerHp - 5);
  about(third(fight, target), normal * vanish.times);
  Object.assign(target, { fearTimer: 0 });
  fight.state.combat.step = 0;
  about(third(fight, target), normal, 'only one of them');
});

test('Shadow Realm takes in everyone the hero stole, and each makes them stronger', () => {
  const target = tank(0, 2);
  const fight = arena({ heroId: 'rogue', learned: [...upTo('rogue', 'shadow_realm').learned, 'stolen_shadow'] }, [target]);
  const first = press(fight, target);
  for (let blow = 0; blow < 12 && !fight.count('shadow-stolen'); blow += 1) press(fight, target);
  const here = fight.state.companions.filter(({ down }) => !down).length;
  assert.equal(here, 1);
  assert.equal(fight.use('skill2', target), 'used');
  assert.equal(fight.state.combat.shadows, 2);
  const { each } = fight.kit.abilities.skill2;
  fight.state.combat.step = 0;
  about(press(fight, target) / first, 1 + 2 * each.pct);
});

test('Dark End spends every shadow at once, and works without any', () => {
  const target = tank(0, 2);
  const fight = arena(having('not_the_end'), [target]);
  const { skill3 } = fight.kit.abilities;
  fight.use('skill3', target);
  about(lost(target), skill3.damage);
  fight.state.combat.shadows = 8;
  fight.state.actionCooldowns.skill3 = 0;
  const before = lost(target);
  fight.use('skill3', target);
  const each = fight.kit.abilities.skill2?.each.pct ?? 0;
  about(lost(target) - before, (skill3.damage + 8 * skill3.perShadow.damage) * (1 + skill3.keeps * each));
  assert.equal(fight.state.combat.shadows, skill3.keeps);
});

test('Shadow Clone: a dark double that only draws the blows', () => {
  const target = tank(0, 2);
  const fight = arena(having('shadow_clone'), [target]);
  const isHere = () => fight.state.companions.some(({ kind, down }) => kind === 'clone' && !down);
  for (let round = 0; round < 4 && !isHere(); round += 1) third(fight, target);
  assert.ok(isHere());
  // Without the thieves of the first row, so that only the clone is left.
  fight.state.companions = fight.state.companions.filter(({ kind }) => kind === 'clone');
  fight.pass(1);
  const before = lost(target);
  fight.pass(2);
  assert.equal(lost(target), before);
});

test('Trading Places: the last blow costs shadows instead, if there are enough', () => {
  const target = tank(0, 2);
  const fight = arena(having('trading_places'), [target]);
  const { tradingPlaces } = fight.kit.passives;
  fight.state.combat.shadows = tradingPlaces.costs + 1;
  fight.combat.hurt('hero', 999, { attacker: target });
  assert.equal(fight.state.playerHp, Math.round(fight.state.playerMaxHp * tradingPlaces.healPct));
  assert.deepEqual([fight.state.combat.shadows, fight.hero.z > target.z], [1, true]);
  fight.state.combat.shadows = 10;
  fight.pass(5);
  fight.combat.hurt('hero', 999, { attacker: target });
  assert.ok(fight.state.playerHp <= 0, 'not twice');
});

test('Nightfall: with enough shadows every hit reaches whoever stands close', () => {
  const [target, near, far] = [tank(0, 2), tank(2, 2), tank(8, 2)];
  const fight = arena(having('nightfall'), [target, near, far]);
  press(fight, target);
  assert.equal(lost(near), 0);
  fight.state.combat.shadows = fight.kit.passives.nightfall.from;
  const hit = press(fight, target);
  about(lost(near), hit * fight.kit.passives.nightfall.pct);
  assert.equal(lost(far), 0);
});

test('only drafts heal a Rogue, but for the last blow of Trading Places', () => {
  const healing = [];
  const look = (value, path) => {
    if (typeof value !== 'object' || value === null) return;
    for (const [key, inner] of Object.entries(value)) {
      if (key === 'tradingPlaces') continue;
      if (/heal|mend|regen|lifesteal/i.test(key)) healing.push(`${path}.${key}`);
      look(inner, `${path}.${key}`);
    }
  };
  look(heroes.roster.rogue, 'rogue');
  assert.deepEqual(healing, []);
});

test('The Abyss fills the counter, if somebody is still standing', () => {
  const king = tank(0, 4, { boss: true });
  const fight = arena({ heroId: 'rogue', learned: [], ultimateId: 'abyss' }, [king]);
  fight.state.combat.charge = 1;
  fight.use('ultimate');
  fight.pass(6);
  assert.equal(fight.state.combat.ultimate, null);
  assert.equal(fight.state.combat.shadows, 10);
});

test('shadows are gone with the fight', () => {
  const target = tank(0, 2);
  const fight = arena(having('grudge'), [target]);
  fight.state.combat.shadows = 5;
  target.hp = 1;
  press(fight, target);
  assert.ok(target.dead);
  assert.equal(fight.state.combat.shadows, 0);
});

test('what one way knows is worth something on the others', () => {
  for (const entry of ['throw_down', 'terror', 'vanish']) {
    const fight = arena(onPath('dagger_booster', 'dagger_booster', entry), []);
    assert.equal(fight.kit.style.name, 'Assassin');
  }
});
