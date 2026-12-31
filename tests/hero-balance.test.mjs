// One whole game with every hero. tests/full compares them with each other.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { DELVE_STEPS } from '../src/game/delve-route.js';
import { WORLD_DATA } from '../src/world-data.js';
import { playAll } from './support/crypt-player.mjs';

const { roster } = WORLD_DATA.heroes;

test('each champion falls to every hero, and the first seal comes with a few skills learned', async () => {
  const runs = Object.keys(roster).map((heroId) => ({ heroId, difficulty: 'standard', seed: 3 }));
  (await playAll(runs)).forEach(({ problem, standing, learnedAt }, index) => {
    const { heroId } = runs[index];
    assert.equal(problem, undefined, `${heroId}: ${problem}`);
    assert.equal(standing, 0, 'nobody was left standing');
    assert.ok(learnedAt['west-seal'] >= (roster[heroId].forms ? 1 : 4) && learnedAt['east-seal'] > learnedAt['west-seal'], `${heroId}: ${JSON.stringify(learnedAt)}`);
  });
  assert.ok(DELVE_STEPS.filter(({ champion }) => champion).length > 0);
});
