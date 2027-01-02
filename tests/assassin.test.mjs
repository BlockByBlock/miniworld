// The Assassin: critical stabs, bombs on the floor, and whatever makes them worse for
// the one enemy it is about.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { normalizeLearned } from '../src/game/skill-tree.js';
import {
  arena, foe, heroes, lost, upTo,
} from './support/arena.mjs';

// Damage is always a whole number.
const about = (actual, expected, message) => assert.ok(Math.abs(actual - expected) <= (expected > 5 ? 0.51 : 0.05), `${message ?? 'it'}: ${actual} instead of ${expected}`);
const tank = (x, z, fields = {}) => foe(x, z, { hp: 1e6, maxHp: 1e6, awake: true, ...fields });
const having = (entry) => upTo('rogue', entry);
const savageOf = (fight) => fight.kit.chain.find(({ id }) => id === 'savage');

function savage(fight, target) {
  const before = lost(target);
  Object.assign(fight.state.combat, { step: 2 });
  fight.state.actionCooldowns.attack = 0;
  assert.equal(fight.use('attack', target), 'used');
  fight.pass(0.4);
  return lost(target) - before;
}
const plant = (fight, ...spots) => { fight.state.combat.bombs = spots.map(([x, z], id) => ({ id, x, z })); };

test('Savage Blow is six stabs into one enemy, and now and then one is critical', () => {
  const [target, beside] = [tank(0, 2), tank(0.5, 2)];
  const fight = arena(having('dagger_booster'), [target, beside]);
  let taken = 0;
  for (let round = 0; round < 300; round += 1) taken += savage(fight, target);
  const { count, damage } = savageOf(fight);
  const { chance, times } = fight.kit.style.stabs;
  const critical = fight.count('critical-hit');
  assert.ok(Math.abs(critical / (300 * count) - chance) < 0.02, `${critical}`);
  about(taken, damage * (300 * count + critical * (times - 1)));
  assert.deepEqual([fight.state.combat.bombs.length, lost(beside)], [critical, 0], 'one bomb for each, and nobody else is hurt');
  for (const bomb of fight.state.combat.bombs) assert.ok(Math.hypot(bomb.x - target.x, bomb.z - target.z) < 1);
});

test('all bombs go off together, and only hurt whoever stands close', () => {
  const [target, near, far] = [tank(0, 2), tank(1.5, 2), tank(3, 2)];
  const fight = arena(having('dagger_booster'), [target, near, far]);
  const { bomb } = fight.kit.passives;
  assert.equal(fight.combat.setOffBombs(), 'no-bombs');
  // Two of them lie between the first two, and one on the other side.
  plant(fight, [0.7, 2], [0.8, 2], [-1, 2]);
  assert.equal(fight.combat.setOffBombs(), null);
  assert.deepEqual([target, near, far].map(lost), [3 * bomb.damage, 2 * bomb.damage, 0]);
  assert.equal(fight.state.combat.bombs.length, 0);
  plant(fight, [0, 2]);
  for (const enemy of [near, far]) enemy.dead = true;
  target.hp = 1;
  savage(fight, target);
  assert.ok(target.dead);
  assert.equal(fight.state.combat.bombs.length, 0, 'gone with the fight');
});

test('Assassinate strikes from behind, always critical, and the hero is back where they were', () => {
  const target = tank(0, 9);
  const fight = arena(having('assassinate'), [target]);
  const { skill4 } = fight.kit.abilities;
  assert.equal(fight.use('skill4', target), 'used');
  about(lost(target), skill4.damage * 2);
  assert.ok(fight.hero.z > 9);
  fight.combat.hurt('hero', 40, { attacker: target });
  assert.equal(fight.state.playerHp, fight.state.playerMaxHp);
  fight.pass(0.5);
  assert.deepEqual([fight.hero.x, fight.hero.z, fight.state.combat.bombs.length], [0, 0, 1]);
  fight.combat.hurt('hero', 40, { attacker: target });
  assert.equal(fight.state.playerHp, fight.state.playerMaxHp, 'nor right after');
  fight.pass(0.4);
  fight.combat.hurt('hero', 40, { attacker: target });
  assert.ok(fight.state.playerHp < fight.state.playerMaxHp, 'but no longer than that');
  const asleep = arena(having('assassinate'), [tank(0, 9, { awake: false })]);
  assert.equal(asleep.combat.pickTarget('skill4'), null, 'nobody is woken up for it');
});

test('Assassinate heals whoever knows it, no third hit does, and only an Assassin has bombs', () => {
  const target = tank(0, 3);
  const fight = arena(having('assassinate'), [target]);
  const { playerMaxHp } = fight.state;
  fight.state.playerHp = 10;
  assert.equal(fight.use('skill4', target), 'used');
  assert.equal(fight.state.playerHp, 10 + Math.round(playerMaxHp * fight.kit.abilities.skill4.healPct));
  fight.pass(1);
  const before = fight.state.playerHp;
  assert.ok(savage(fight, target) > 0);
  assert.equal(fight.state.playerHp, before);

  // The others heal with it as well, and with nothing else.
  for (const branch of heroes.roster.rogue.tree.slice(0, 2)) {
    const first = upTo('rogue', branch.skills[2].id, 3).learned;
    const learned = normalizeLearned(heroes.roster.rogue, [...first, ...upTo('rogue', branch.skills[1].id, 3).learned, ...having('assassinate').learned]);
    const { kit } = arena({ heroId: 'rogue', learned }, []);
    assert.equal(kit.style.name, branch.name);
    assert.match(kit.abilities.skill4.description, /heals you by 15%/);
    assert.doesNotMatch(kit.abilities.skill4.description, /bomb/i);
    // Nor do they have any bombs, not even from the smoke.
    const victim = tank(0, 3);
    const other = arena({ heroId: 'rogue', learned: [...learned, ...upTo('rogue', 'into_the_smoke').learned.filter((entry) => !learned.includes(entry))] }, [victim]);
    other.state.playerHp = 10;
    for (let press = 0; press < 3; press += 1) {
      assert.equal(other.use('attack', victim), 'used');
      other.pass(0.8);
    }
    assert.equal(other.count(branch === heroes.roster.rogue.tree[0] ? 'rising-spin' : 'backstab'), 1);
    assert.equal(other.state.playerHp, 10);
    assert.equal(other.use('skill4', victim), 'used');
    assert.equal(other.state.playerHp, 10 + Math.round(other.state.playerMaxHp * other.kit.abilities.skill4.healPct));
    other.pass(1);
    assert.ok(lost(victim) > 0);
    assert.deepEqual([other.state.combat.bombs.length, other.combat.setOffBombs()], [0, 'no-bombs']);
  }
});

test('Dagger Mastery: the next stab is likelier after every dull one, and on other ways every hit with key 1', () => {
  const share = (learned) => {
    const target = tank(0, 2);
    const fight = arena({ heroId: 'rogue', learned }, [target]);
    for (let round = 0; round < 200; round += 1) savage(fight, target);
    return fight.count('critical-hit') / (200 * (savageOf(fight)?.count ?? 1));
  };
  assert.ok(share(['dagger_mastery']) > 0.2);
  const target = tank(0, 2);
  const shadow = arena({ heroId: 'rogue', learned: ['grudge', 'grudge', 'dagger_mastery'] }, [target]);
  for (let blow = 0; blow < 60; blow += 1) {
    shadow.state.actionCooldowns.attack = 0;
    shadow.use('attack', target);
  }
  assert.ok(shadow.count('critical-hit') >= 11);
  assert.equal(shadow.state.combat.bombs.length, 0);
});

test('Smokescreen: whoever stands in it misses now and then, and never with what is on the floor', () => {
  const [small, king] = [tank(0, 2), tank(1, 2, { boss: true })];
  const fight = arena(having('smokescreen'), [small, king]);
  const { smoke } = fight.kit.passives;
  fight.use('signature', small);
  assert.equal(fight.state.combat.smokes.length, 2);
  for (const [attacker, miss] of [[small, smoke.miss], [king, smoke.bossMiss]]) {
    let missed = 0;
    for (let blow = 0; blow < 100; blow += 1) {
      fight.state.playerHp = 100;
      fight.combat.hurt('hero', 10, { attacker });
      if (fight.state.playerHp === 100) missed += 1;
    }
    assert.ok(Math.abs(missed / 100 - miss) < 0.06, `${missed} instead of ${miss}`);
  }
  fight.state.playerHp = 100;
  fight.combat.hurt('hero', 10, { attacker: small, isMark: true });
  assert.equal(fight.state.playerHp, 90);
  fight.pass(smoke.seconds + 0.1);
  assert.equal(fight.state.combat.smokes.length, 0);
});

test('Into the Smoke: harder and with two bombs from inside of it', () => {
  const target = tank(0, 4);
  const fight = arena(having('into_the_smoke'), [target]);
  fight.use('skill4', target);
  const outside = lost(target);
  fight.pass(5);
  fight.state.combat.bombs = [];
  fight.state.combat.smokes = [{ x: 0, z: 0, radius: 2, left: 5 }];
  const before = lost(target);
  fight.use('skill4', target);
  const { intoSmoke } = fight.kit.passives;
  about((lost(target) - before) / outside, 1 + intoSmoke.pct);
  assert.equal(fight.state.combat.bombs.length, intoSmoke.bombs);
});

test('Dagger Booster: faster, and faster still after the third hit', () => {
  const pace = (fight) => fight.combat.cooldownFor('attack');
  assert.ok(pace(arena(having('dagger_booster'), [])) < pace(arena(having('dagger_mastery'), [])));
  const target = tank(0, 2);
  const fight = arena(having('dagger_booster.warmed_up'), [target]);
  const before = pace(fight);
  savage(fight, target);
  assert.ok(pace(fight) < before);
  fight.pass(4);
  about(pace(fight), before);
});

test('Boomerang Step: through the enemy and back, not with every third hit', () => {
  const target = tank(0, 2);
  const fight = arena(having('boomerang_step'), [target]);
  savage(fight, target);
  fight.pass(1);
  assert.equal(fight.count('stepped-through'), 2);
  savage(fight, target);
  fight.pass(1);
  assert.equal(fight.count('stepped-through'), 2, 'not again so soon');
});

test('Chain Reaction: the more, the harder each, up to a limit', () => {
  const target = tank(0, 2);
  const fight = arena(having('chain_reaction'), [target]);
  const { bomb, chainReaction } = fight.kit.passives;
  const off = (count) => {
    const before = lost(target);
    plant(fight, ...Array.from({ length: count }, () => [0, 2]));
    fight.combat.setOffBombs();
    return lost(target) - before;
  };
  about(off(4), 4 * bomb.damage * (1 + 4 * chainReaction.pct));
  about(off(100), 100 * bomb.damage * (1 + chainReaction.most));
});

test('Shadow Shifter: now and then a blow misses, and Assassinate is ready again', () => {
  const target = tank(0, 2, { boss: true });
  const fight = arena(having('shadow_shifter.strike_back'), [target]);
  const { shifter } = fight.kit.passives;
  let dodged = 0;
  for (let blow = 0; blow < 100; blow += 1) {
    Object.assign(fight.state, { playerHp: 100 });
    fight.state.actionCooldowns.skill4 = 3;
    fight.combat.hurt('hero', 10, { attacker: target });
    if (fight.state.playerHp < 100) assert.equal(fight.state.actionCooldowns.skill4, 3);
    else {
      dodged += 1;
      assert.equal(fight.state.actionCooldowns.skill4, 0);
    }
  }
  assert.ok(Math.abs(dodged / 100 - shifter.chance) < 0.05, `${dodged}`);
});

test('Alone With You: the fewer others are left, the harder', () => {
  const damage = (others, asleep = 0, learned = having('alone_with_you').learned) => {
    const target = tank(0, 2);
    const crowd = Array.from({ length: others + asleep }, (_, index) => tank(5 + index, 2, { awake: index < others }));
    const fight = arena({ heroId: 'rogue', learned }, [target, ...crowd]);
    fight.use('skill4', target);
    return lost(target);
  };
  const { pct } = arena(having('alone_with_you'), []).kit.passives.alone;
  const nothing = damage(3);
  about(damage(0) / nothing, 1 + pct);
  about(damage(1) / nothing, 1 + pct / 2);
  about(damage(2) / nothing, 1 + pct / 4);
  about(damage(0, 3) / nothing, 1 + pct, 'who sleeps does not count');
});

test('Asura Strike: all of it into the strongest, the rest with the last blow, and back again', () => {
  const [small, king] = [foe(0, 3, { awake: true }), tank(0, 9, { boss: true })];
  const fight = arena({ heroId: 'rogue', learned: [], ultimateId: 'asuraStrike' }, [small, king]);
  const ability = fight.kit.abilities.ultimate;
  fight.state.combat.charge = 1;
  fight.use('ultimate');
  assert.ok(Math.abs(fight.hero.z - king.z) < 2, 'beside the strongest');
  fight.pass(ability.first + ability.every * 5);
  assert.ok(lost(king) > 0 && lost(small) === 0);
  // All around them, and nothing gets through until it is over.
  const sides = new Set();
  let strikes = 0;
  while (fight.state.combat.ultimate) {
    assert.ok(Math.hypot(fight.hero.x - king.x, fight.hero.z - king.z) < 2);
    sides.add(Math.round((Math.atan2(fight.hero.x - king.x, fight.hero.z - king.z) * 5) / Math.PI / 2));
    fight.combat.hurt('hero', 500, { attacker: king });
    strikes += 1;
    fight.pass(0.05);
  }
  assert.ok(strikes > 40 && sides.size >= 5, `${strikes} strikes, ${sides.size} sides`);
  assert.equal(fight.state.playerHp, fight.state.playerMaxHp);
  fight.combat.hurt('hero', 5, { attacker: king });
  assert.ok(fight.state.playerHp < fight.state.playerMaxHp, 'and no longer than that');
  assert.ok(small.dead);
  about(lost(king) / king.maxHp, ability.share.boss);
  assert.deepEqual([fight.hero.x, fight.hero.z], [0, 0]);
});
