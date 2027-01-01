// What keeps each way to fight on its feet, now that nobody has a shield for everything: what
// heals the hero a little, softens a blow, or takes it away.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { arena, foe, upTo } from './support/arena.mjs';

const tank = (x, z, fields) => foe(x, z, { hp: 1e6, maxHp: 1e6, ...fields });
// Next to the hero, with room for some health to come back.
const hurtHero = (choice, enemies, options) => {
  const fight = arena(choice, enemies, {}, options);
  fight.state.playerHp = Math.round(fight.state.playerMaxHp / 2);
  return fight;
};
const blow = (fight, attacker, amount = 20) => {
  const before = fight.state.playerHp;
  fight.combat.hurt('hero', amount, { attacker });
  return before - fight.state.playerHp;
};
const shareOf = (fight, share) => Math.round(fight.state.playerMaxHp * share);

test('Knight, Duelist: a good parry and what it earns give some health back', () => {
  const attacker = tank(0, 2);
  const fight = hurtHero(upTo('knight', 'riposte'), [attacker]);
  fight.use('interrupt');
  assert.equal(blow(fight, attacker), -shareOf(fight, fight.kit.style.reward.healPct));
  const before = fight.state.playerHp;
  fight.combat.pickUse('shieldSlam');
  fight.use('attack', attacker);
  assert.equal(fight.state.playerHp - before, shareOf(fight, fight.kit.passives.answer.healPct));
});

test('Knight, Bastion: a blow that is thrown back heals, too', () => {
  const attacker = tank(0, 2);
  const plain = hurtHero(upTo('knight', 'reflection'), [attacker]);
  const { healPct } = plain.kit.style.reflection;
  blow(plain, attacker);
  assert.ok(plain.events.some(({ type, amount }) => type === 'hero-healed' && amount === shareOf(plain, healPct)), 'a little');
});

test('Knight, Paladin: full light softens blows', () => {
  const attacker = tank(0, 2);
  const taken = (light) => {
    const fight = hurtHero(upTo('knight', 'radiance'), [attacker]);
    fight.state.combat.light = light;
    return { amount: blow(fight, attacker, 50), fight };
  };
  const { fight, amount } = taken(1);
  assert.equal(taken(0.5).amount, 50);
  assert.equal(amount, Math.round(50 * (1 - fight.kit.style.radiance.armorPct)));
});

test('Knight, Paladin: holy ground heals as long as somebody burns on it', () => {
  const back = (z) => {
    const target = tank(0, 3);
    const fight = hurtHero(upTo('knight', 'consecrate'), [target]);
    for (let press = 0; press < 40 && fight.state.combat.zones.length === 0; press += 1) {
      fight.state.actionCooldowns.attack = 0;
      fight.use('attack', target);
      fight.pass(0.3);
    }
    assert.ok(fight.state.combat.zones.length > 0);
    Object.assign(target, { z });
    fight.state.playerHp = 10;
    fight.pass(1.5);
    return fight.state.playerHp - 10;
  };
  assert.ok(back(3) > 0);
  assert.equal(back(40), 0, 'nobody is there');
});

test('Beastmaster, Aqua Master: whoever is soaked hits weaker', () => {
  const attacker = tank(0, 2);
  const taken = (soakedTimer) => {
    const fight = hurtHero(upTo('beastmaster', 'dolphin_dive'), [attacker]);
    Object.assign(attacker, { soakedTimer });
    return { amount: blow(fight, attacker, 50), weakPct: fight.kit.passives.dive.weakPct };
  };
  assert.equal(taken(0).amount, 50);
  const { amount, weakPct } = taken(3);
  assert.equal(amount, Math.round(50 * (1 - weakPct)));
});

test('Beastmaster, Sniper: a blow makes them leap away, and a smoke bomb stuns and slows whoever is close', () => {
  const [attacker, beside, away] = [tank(0, 1.5), tank(1.5, 0), tank(0, 12)];
  const fight = hurtHero(upTo('beastmaster', 'hop_back'), [attacker, beside, away]);
  const { escape, safe, smoke } = fight.kit.passives.hopBack;
  assert.equal(blow(fight, attacker), 20);
  assert.deepEqual([fight.count('hopped-back'), fight.count('smoke-bomb')], [1, 1]);
  assert.deepEqual([attacker, beside, away].map(({ stunTimer }) => stunTimer), [smoke.stun.seconds, smoke.stun.seconds, 0]);
  const slowed = smoke.stun.seconds + smoke.slowSeconds;
  assert.deepEqual([attacker, beside, away].map(({ slowTimer }) => slowTimer), [slowed, slowed, 0]);
  assert.equal(blow(fight, attacker), 0, 'nothing hurts in the leap');
  fight.pass(0.3);
  assert.ok(fight.hero.z < -1, 'away from the one who struck');
  assert.equal(fight.count('back-shot'), 1);
  fight.pass(Math.max(safe, smoke.stun.seconds));
  assert.ok(beside.stunTimer === 0 && beside.slowTimer > 1, 'the slow is for when they come out of it');
  assert.equal(blow(fight, attacker), 20, 'and that ends');
  assert.equal(fight.count('hopped-back'), 1, 'not with every blow');
  fight.pass(escape);
  fight.state.playerHp = fight.state.playerMaxHp;
  blow(fight, attacker);
  assert.equal(fight.count('hopped-back'), 2);
});

// Quick shots only, one after the other, at somebody who stays where they are.
const shoot = (fight, target, times) => {
  for (let shot = 0; shot < times; shot += 1) {
    Object.assign(fight.state.combat, { aim: 0, shots: 0 });
    fight.state.actionCooldowns.attack = 0;
    assert.equal(fight.use('attack', target), 'used');
  }
};

test('Beastmaster, Sniper: with Far Away, quick shots slow whoever they hit, even bosses', () => {
  const [target, beside, boss] = [tank(0, 6), tank(1, 6), tank(-3, 6, { boss: true })];
  const plain = arena(upTo('beastmaster', 'headshot'), [target]);
  shoot(plain, target, 1);
  assert.equal(target.slowTimer, 0);
  const fight = arena(upTo('beastmaster', 'far_away'), [target, beside, boss]);
  const { slowSeconds } = fight.kit.passives.farAway;
  shoot(fight, target, 1);
  shoot(fight, boss, 1);
  assert.deepEqual([target, beside, boss].map(({ slowTimer }) => slowTimer), [slowSeconds, 0, slowSeconds]);
});

test('Beastmaster, Sniper: steady hands shove whoever is hit, but no boss, and not out of reach', () => {
  const [target, boss] = [tank(0, 3), tank(3, 0, { boss: true })];
  const fight = arena(upTo('beastmaster', 'steady_hands'), [target, boss]);
  for (const enemy of [target, boss]) enemy.awake = true;
  const { most, push } = fight.kit.passives.steady;
  fight.pass(0.1);
  shoot(fight, target, most);
  assert.equal(target.z, 3, 'not before the hero has stood still for long enough');
  shoot(fight, target, 1);
  assert.ok(Math.abs(target.z - 3 - push) < 1e-9);
  shoot(fight, boss, 1);
  assert.deepEqual([boss.x, boss.z, fight.count('shoved')], [3, 0, 1], 'too heavy');
  shoot(fight, target, 12);
  assert.ok(target.z < fight.kit.chain[0].range, 'the next shot still reaches');
  // One step, and it starts over.
  Object.assign(target, { z: 3 });
  fight.hero.x = 1;
  fight.pass(0.1);
  shoot(fight, target, 1);
  assert.equal(target.z, 3);
});

test('Beastmaster, Sniper: an open weak spot, a twin of straw, and a companion all soften blows while they last', () => {
  const attacker = tank(0, 6, { awake: true });
  const open = (skill) => {
    const fight = hurtHero(upTo('beastmaster', skill), [attacker]);
    // Hop Back is on the way to all of them, and would leap out of the next blow.
    fight.state.combat.hopWait = 99;
    return fight;
  };
  const softened = (armorPct) => Math.round(100 * (1 - armorPct));
  const hit = (fight) => {
    fight.state.playerHp = fight.state.playerMaxHp = 1000;
    return blow(fight, attacker, 100);
  };

  const still = open('hold_still');
  assert.equal(hit(still), 100);
  Object.assign(still.state.combat, { aim: 1, aimId: attacker.id });
  assert.equal(hit(still), softened(still.kit.passives.holdStill.armorPct));
  assert.equal(still.state.combat.aim, 0);
  assert.equal(hit(still), 100, 'that blow has closed it');

  const twin = open('straw_twin');
  assert.equal(hit(twin), 100);
  twin.pass(0.1);
  assert.equal(hit(twin), softened(twin.kit.style.twin.armorPct));
  twin.pass(twin.kit.style.twin.seconds + 0.1);
  assert.equal(hit(twin), 100, 'until it goes');

  const loyal = open('companion');
  assert.equal(hit(loyal), softened(loyal.kit.style.companion.armorPct));
  loyal.state.companions.find(({ kind }) => kind === 'wolf').down = true;
  assert.equal(hit(loyal), 100, 'not while the wolf is down');
});

test('Beastmaster: blows are weaker while the giant crossbow stands, and its bolts hit harder', () => {
  const target = tank(0, 4);
  const fight = arena(upTo('beastmaster', 'giant_crossbow'), [target]);
  // Hop Back is on the way to it, and would leap out of the next blow.
  fight.state.combat.hopWait = 99;
  const { armorPct, damage, seconds } = fight.kit.abilities.skill3;
  assert.equal(blow(fight, target, 20), 20);
  fight.use('skill3');
  assert.equal(blow(fight, target, 20), Math.round(20 * (1 - armorPct)));
  fight.state.actionCooldowns.attack = 0;
  fight.use('attack', target);
  const bitten = target.maxHp - target.hp;
  fight.pass(0.1);
  assert.ok(target.maxHp - target.hp - bitten >= damage);
  fight.pass(seconds);
  assert.equal(blow(fight, target, 20), 20, 'and that ends');
});

test('Beastmaster: bolts from the giant crossbow hit bosses and champions harder', () => {
  const biteOf = (extra) => {
    const target = tank(0, 4, extra);
    const fight = arena(upTo('beastmaster', 'giant_crossbow'), [target]);
    fight.use('skill3');
    fight.use('attack', target);
    fight.pass(0.3);
    return target.maxHp - target.hp;
  };
  const { toughPct } = arena(upTo('beastmaster', 'giant_crossbow'), []).kit.abilities.skill3;
  const share = biteOf({ champion: true }) / biteOf({});
  assert.ok(Math.abs(share - (1 + toughPct)) < 0.05, `a champion takes ${share} times as much`);
  assert.ok(biteOf({ boss: true }) > biteOf({}));
});

test('Beastmaster: a giant crossbow and a hero like a rock share the softening, so some of a blow is left', () => {
  const target = tank(0, 4);
  const { learned } = upTo('beastmaster', 'steady_hands.like_a_rock');
  const fight = hurtHero({ heroId: 'beastmaster', learned: [...learned, ...upTo('beastmaster', 'giant_crossbow').learned.filter((id) => !learned.includes(id))] }, [target]);
  Object.assign(fight.state.combat, { hopWait: 99, steady: 1 });
  fight.use('skill3');
  const { abilities: { skill3 }, passives: { steady } } = fight.kit;
  assert.equal(blow(fight, target, 50), Math.round(50 * (1 - skill3.armorPct) * (1 - steady.armorPct)));
});

test('nobody who has not learned to leap does, and nobody leaps from the dead', () => {
  const attacker = tank(0, 1.5);
  const plain = hurtHero(upTo('beastmaster', 'headshot'), [attacker]);
  blow(plain, attacker);
  const late = hurtHero(upTo('beastmaster', 'hop_back'), [Object.assign(attacker, { dead: true })]);
  blow(late, attacker);
  assert.deepEqual([plain.count('hopped-back'), late.count('hopped-back')], [0, 0]);
});
