// What Hop Back does for a Pack Leader and an Aqua Master.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { normalizeLearned, styleBranch } from '../src/game/skill-tree.js';
import {
  arena, foe, heroes, lost, upTo,
} from './support/arena.mjs';

const tank = (x, z, fields) => foe(x, z, { hp: 1e6, maxHp: 1e6, ...fields });
const { beastmaster } = heroes.roster;
const LEADERS = { 'Pack Leader': ['second_wolf', 'up_again'], 'Aqua Master': ['stun_ray', 'dolphin_dive'] };
function led(name, entry) {
  const learned = normalizeLearned(beastmaster, [...LEADERS[name].flatMap((id) => upTo('beastmaster', id, 2).learned), ...upTo('beastmaster', entry).learned]);
  assert.equal(styleBranch(beastmaster, learned).name, name);
  return { heroId: 'beastmaster', learned };
}
const hit = (fight, attacker) => {
  fight.state.playerHp = Math.round(fight.state.playerMaxHp / 2);
  fight.combat.hurt('hero', 20, { attacker });
};

for (const name of Object.keys(LEADERS)) {
  test(`${name}: a blow makes the hero leap away, with smoke, safety, and a quick shot`, () => {
    for (const entry of ['hop_back', 'hop_back.parting_shot', 'hop_back.head_start']) {
      const attacker = tank(0, 1.5);
      const fight = arena(led(name, entry), [attacker]);
      const { escape, times, smoke } = fight.kit.passives.hopBack;
      hit(fight, attacker);
      assert.deepEqual([fight.count('hopped-back'), fight.count('smoke-bomb'), fight.count('safe')], [1, 1, 1], entry);
      assert.equal(attacker.stunTimer, smoke.stun.seconds);
      const before = fight.state.playerHp;
      fight.combat.hurt('hero', 20, { attacker });
      assert.equal(fight.state.playerHp, before, 'nothing hurts in the leap');
      const struck = lost(attacker);
      // Only the shot at the end of the leap is the hero's own here.
      for (let step = 0; step < 7; step += 1) fight.combat.tick(0.05);
      assert.ok(fight.hero.z < -1);
      const [shot] = fight.events.filter(({ type }) => type === 'back-shot');
      assert.equal(shot.ability.id, 'shot1');
      assert.ok(lost(attacker) - struck >= Math.round(shot.ability.damage * times), entry);
      assert.deepEqual([fight.count('aimed'), fight.state.combat.aim], [0, 0], 'no weak spot');
      for (let step = 0; step < 20 * (escape - 1); step += 1) fight.combat.tick(0.05);
      hit(fight, attacker);
      assert.equal(fight.count('hopped-back'), 1, 'not yet');
      for (let step = 0; step < 30; step += 1) fight.combat.tick(0.05);
      hit(fight, attacker);
      assert.equal(fight.count('hopped-back'), 2, `again after ${escape} seconds`);
    }
  });
}

test('Hop Back comes back sooner elsewhere than at home, where it is as it was', () => {
  const escape = (choice) => arena(choice, []).kit.passives.hopBack.escape;
  assert.equal(escape(upTo('beastmaster', 'hop_back')), 18);
  assert.equal(escape(led('Pack Leader', 'hop_back')), 9);
});
