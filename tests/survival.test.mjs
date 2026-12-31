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

test('Knight, Duelist: a parry gives some health back', () => {
  const attacker = tank(0, 2);
  const fight = hurtHero(upTo('knight', 'riposte'), [attacker]);
  let change = 1;
  while (fight.count('parried') === 0) change = blow(fight, attacker);
  assert.equal(-change, shareOf(fight, fight.kit.passives.answer.healPct));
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

test('Beastmaster, Sniper: a blow makes them leap away, and a smoke bomb stuns whoever is close', () => {
  const [attacker, beside, away] = [tank(0, 1.5), tank(1.5, 0), tank(0, 12)];
  const fight = hurtHero(upTo('beastmaster', 'hop_back'), [attacker, beside, away]);
  const { escape, safe, smoke } = fight.kit.passives.hopBack;
  assert.equal(blow(fight, attacker), 20);
  assert.deepEqual([fight.count('hopped-back'), fight.count('smoke-bomb')], [1, 1]);
  assert.deepEqual([attacker, beside, away].map(({ stunTimer }) => stunTimer), [smoke.stun.seconds, smoke.stun.seconds, 0]);
  assert.equal(blow(fight, attacker), 0, 'nothing hurts in the leap');
  fight.pass(0.3);
  assert.ok(fight.hero.z < -1, 'away from the one who struck');
  assert.equal(fight.count('back-shot'), 1);
  fight.pass(safe + 0.1);
  assert.equal(blow(fight, attacker), 20, 'and that ends');
  assert.equal(fight.count('hopped-back'), 1, 'not with every blow');
  fight.pass(escape);
  fight.state.playerHp = fight.state.playerMaxHp;
  blow(fight, attacker);
  assert.equal(fight.count('hopped-back'), 2);
});

test('nobody who has not learned to leap does, and nobody leaps from the dead', () => {
  const attacker = tank(0, 1.5);
  const plain = hurtHero(upTo('beastmaster', 'headshot'), [attacker]);
  blow(plain, attacker);
  const late = hurtHero(upTo('beastmaster', 'hop_back'), [Object.assign(attacker, { dead: true })]);
  blow(late, attacker);
  assert.deepEqual([plain.count('hopped-back'), late.count('hopped-back')], [0, 0]);
});
