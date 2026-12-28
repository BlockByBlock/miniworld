import { strict as assert } from 'node:assert';
import test from 'node:test';

import { emptyAllocation, getClassSkillTree, presetAllocation, validateAllocation } from '../src/game/skill-tree.js';
import { advanceBurn, igniteTarget } from '../src/game/world-rules.js';
import { WORLD_DATA } from '../src/world-data.js';
import { simulateBuild } from './support/build-sim.mjs';

const tree = getClassSkillTree(WORLD_DATA);
const OATHS = Object.keys(tree.oaths);
const unskilled = simulateBuild(tree, null);

test('starter builds are clearly stronger than no skills, but Heroic health outpaces them', () => {
  const { enemyHpMult } = WORLD_DATA.difficulties.heroic;
  for (const oath of OATHS) {
    const power = simulateBuild(tree, presetAllocation(tree, oath)).dps / unskilled.dps;
    assert.ok(power > 1.3, `${oath} preset is only ${power.toFixed(2)}x an unskilled knight`);
    assert.ok(power < enemyHpMult, `${oath} preset at ${power.toFixed(2)}x beats Heroic health at ${enemyHpMult}x`);
  }
});

test('no Oath can keep Ward up almost all the time', () => {
  for (const oath of OATHS) {
    const allocation = {
      ...emptyAllocation(tree, oath),
      ranks: { core_stride: 2, core_cadence: 2, core_ward_surge: 1, rime_breaker: 2, rime_aegis: 2 },
    };
    assert.equal(validateAllocation(tree, allocation).ok, true);
    const { wardUptime } = simulateBuild(tree, allocation);
    assert.ok(wardUptime < 0.8, `${oath} keeps Ward up ${(wardUptime * 100).toFixed(0)}% of the time`);
  }
});

test('a full burn deals exactly the damage its description promises', () => {
  const burns = tree.nodes.find(({ id }) => id === 'pyro_burn').rankEffects.map(({ abilities }) => abilities.fire);
  burns.push(tree.oaths.pyromancy.signature);
  for (const { burnDamage, burnDuration } of [...burns, { burnDamage: 13, burnDuration: 4 }]) {
    for (const step of [1 / 144, 1 / 60, 0.05, 0.1, 0.7]) {
      const target = {};
      igniteTarget(target, burnDamage, burnDuration);
      let total = 0;
      for (let time = 0; time < burnDuration + 1; time += step) total += advanceBurn(target, step);
      assert.equal(total, burnDamage, `${burnDamage} burn at ${step}s steps`);
    }
  }
});
