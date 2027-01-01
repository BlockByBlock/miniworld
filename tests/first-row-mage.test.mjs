// What the Mage's first skills do while another way to fight leads.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { findSkill, normalizeLearned, styleBranch } from '../src/game/skill-tree.js';
import {
  arena, foe, heroes, lost, upTo,
} from './support/arena.mjs';

const tank = (x, z, fields) => foe(x, z, { hp: 1e6, maxHp: 1e6, ...fields });
const { mage } = heroes.roster;

// Two skills of the way to fight, at all their levels, and then the one from elsewhere.
const LEADERS = { Fire: ['too_hot', 'wildfire'], Frost: ['ice_armor', 'frostbite'], Time: ['slow_world', 'echo'] };
function led(name, ...entries) {
  const learned = normalizeLearned(mage, [...LEADERS[name].flatMap((id) => upTo('mage', id, 2).learned), ...entries.flatMap((entry) => upTo('mage', entry).learned)]);
  assert.equal(styleBranch(mage, learned).name, name);
  return { heroId: 'mage', learned };
}
// Without the echo, which would cast some of it twice.
const time = (...entries) => {
  const learned = normalizeLearned(mage, [...upTo('mage', 'slow_world', 2).learned, ...upTo('mage', 'stand_still', 1).learned, ...entries.flatMap((entry) => upTo('mage', entry).learned)]);
  assert.equal(styleBranch(mage, learned).name, 'Time');
  return { heroId: 'mage', learned };
};
function swing(fight, target, times = 1) {
  for (let index = 0; index < times; index += 1) {
    fight.state.actionCooldowns.attack = 0;
    assert.equal(fight.use('attack', target), 'used');
  }
}
const blow = (fight, attacker, share) => {
  const { playerMaxHp } = fight.state;
  fight.state.playerHp = Math.round(playerMaxHp * 0.9);
  const before = fight.state.playerHp;
  fight.combat.hurt('hero', playerMaxHp * share, { attacker });
  return before - fight.state.playerHp;
};
const taken = (fight, attacker, share) => {
  fight.combat.hurt('hero', fight.state.playerMaxHp * share, { attacker });
  return fight.events.findLast(({ type }) => type === 'hero-hit').amount;
};

test('Triple Bolt in Frost: three shards, and only the aimed one is cold', () => {
  const crowd = () => [tank(0, 5), tank(2, 5), tank(-2, 5)];
  for (const entry of ['triple_bolt', 'triple_bolt.five_bolts', 'triple_bolt.hot_sparks']) {
    const foes = crowd();
    const fight = arena(led('Frost', entry), foes);
    const { damage, splits } = fight.kit.chain[0];
    swing(fight, foes[0]);
    assert.equal(fight.count('released'), 1);
    assert.equal(foes.reduce((sum, enemy) => sum + lost(enemy), 0), Math.round(damage) * splits, entry);
    assert.deepEqual(foes.slice(1).map(({ cold }) => cold), [0, 0]);
    assert.ok(foes[0].cold > 0);
  }
  // Whoever is alone gets all of them, and freezes no faster than from one shard.
  const [plain, split] = [tank(0, 5), tank(0, 5)];
  for (const [entries, target] of [[[], plain], [['triple_bolt.five_bolts'], split]]) {
    const fight = arena(led('Frost', ...entries), [target]);
    swing(fight, target, 2);
  }
  assert.equal(split.cold, plain.cold);
  assert.ok(lost(split) > lost(plain));
});

test('Triple Bolt in Frost: the extra shards knock no splinter off the ice', () => {
  const [iced, other] = [tank(0, 5, { frozenTimer: 9 }), tank(0, 7)];
  const fight = arena(led('Frost', 'brittle.splinters', 'triple_bolt'), [iced, other]);
  swing(fight, iced);
  assert.equal(fight.state.combat.pending.filter(({ type }) => type === 'splinter').length, 1);
});

test('Triple Bolt in Time: the damage of one pulse, shared out', () => {
  const whole = arena(time(), []).kit.chain[0].damage;
  for (const [entry, most] of [['triple_bolt', 1.15], ['triple_bolt.five_bolts', 1.8], ['triple_bolt.hot_sparks', 1.6]]) {
    const target = tank(0, 5);
    const fight = arena(time(entry), [target]);
    swing(fight, target);
    const { splits } = fight.kit.chain[0];
    assert.ok(splits >= 3 && lost(target) >= whole && lost(target) <= whole * most, `${entry}: ${lost(target)} of ${whole}`);
  }
});

test('Warm Heart in Frost: everybody who freezes solid gives some health back', () => {
  for (const [entry, burns] of [['warm_heart', false], ['warm_heart.fireplace', false], ['warm_heart.hot_blooded', true]]) {
    const [foeHit, boss] = [tank(0, 5), tank(2, 5, { boss: true })];
    const fight = arena(led('Frost', entry), [foeHit, boss], { playerHp: 10 });
    const { healPct, bossPct, damage = 0 } = fight.kit.passives.warmIce;
    assert.equal(damage > 0, burns);
    let health = 10;
    for (const [enemy, share] of [[foeHit, healPct], [boss, bossPct]]) {
      enemy.cold = 0.999;
      const before = lost(enemy);
      swing(fight, enemy);
      assert.ok(enemy.frozenTimer > 0);
      health += Math.round(fight.state.playerMaxHp * share);
      assert.equal(fight.state.playerHp, health, entry);
      assert.equal(lost(enemy) - before > Math.round(fight.kit.chain[0].damage) + 1, burns);
    }
    assert.equal(fight.count('warm-spark'), 2);
  }
});

test('Warm Heart in Time: every enemy that Rewind hits gives a little back', () => {
  const foes = [tank(0, 5), tank(3, 5), tank(-3, 5)];
  const fight = arena(time('warm_heart.hot_blooded'), foes, { playerHp: 10 });
  const { healPct, damage } = fight.kit.passives.warmRewind;
  fight.state.combat.step = 2;
  swing(fight, foes[0]);
  assert.equal(fight.state.playerHp, 10 + Math.floor(fight.state.playerMaxHp * healPct * 3));
  assert.equal(lost(foes[1]), Math.round(fight.kit.chain[2].damage + damage));
  assert.equal(fight.count('warm-spark'), 3);
});

test('Undo in Fire and Frost: part of a heavy blow comes back, now and then', () => {
  for (const name of ['Fire', 'Frost']) {
    const attacker = tank(0, 8);
    const fight = arena(led(name, 'undo'), [attacker]);
    const { share, wait, above } = fight.kit.passives.undoBlow;
    blow(fight, attacker, above * 0.8);
    assert.equal(fight.count('undone'), 0, 'a light blow stays');
    const cost = blow(fight, attacker, 0.4);
    const amount = fight.events.findLast(({ type }) => type === 'hero-hit').amount;
    assert.equal(cost, amount - Math.round(amount * share), name);
    blow(fight, attacker, 0.4);
    assert.equal(fight.count('undone'), 1, 'not again yet');
    fight.pass(wait + 0.1);
    blow(fight, attacker, 0.4);
    assert.equal(fight.count('undone'), 2);
    assert.equal(lost(attacker), 0);
  }
});

test('Undo elsewhere: Good as New heals more, Have It Back strikes, and a deadly blow still kills', () => {
  const attacker = tank(0, 8);
  const good = arena(led('Fire', 'undo.good_as_new'), [attacker]);
  const { share, healPct } = good.kit.passives.undoBlow;
  good.state.playerHp = Math.round(good.state.playerMaxHp * 0.6);
  const before = good.state.playerHp;
  const amount = taken(good, attacker, 0.3);
  assert.equal(good.state.playerHp, before - amount + Math.round(amount * share + good.state.playerMaxHp * healPct));

  const back = arena(led('Fire', 'undo.give_it_back'), [attacker]);
  const struck = taken(back, attacker, 0.4);
  assert.equal(lost(attacker), Math.round(struck * back.kit.passives.undoBlow.paybackPct));

  const dying = arena(led('Fire', 'undo'), [attacker]);
  dying.combat.hurt('hero', dying.state.playerMaxHp * 5, { attacker });
  assert.deepEqual([dying.state.playerHp, dying.count('undone')], [0, 0]);
});

test('the Mage keeps what these skills did at home', () => {
  const kit = (...entries) => arena({ heroId: 'mage', learned: entries.flatMap((entry) => upTo('mage', entry).learned) }, []).kit;
  assert.deepEqual([kit('triple_bolt').chain[0].damage, kit('warm_heart').passives.warmIce, kit('undo').passives.undoBlow], [6, undefined, undefined]);
  assert.ok(findSkill(mage, 'undo').elsewhere.every(({ paths }) => !paths.includes('Time')));
});

test('Triple Bolt in Time: a past self throws along with all of a pulse, not one piece', () => {
  const thrown = (...entries) => {
    const target = tank(0, 5);
    const fight = arena(time('second_self', ...entries), [target]);
    fight.state.combat.step = 2;
    swing(fight, target);
    fight.state.combat.step = 0;
    swing(fight, target);
    const before = lost(target);
    fight.pass(0.3);
    assert.equal(fight.count('self-throws'), 1);
    return lost(target) - before;
  };
  assert.equal(thrown('triple_bolt'), thrown());
});
