import { strict as assert } from 'node:assert';
import test from 'node:test';

import { DELVE_STEPS } from '../src/game/delve-route.js';
import { WORLD_DATA } from '../src/world-data.js';
import { BUILDS, playAll } from './support/crypt-player.mjs';

const { roster } = WORLD_DATA.heroes;

// Every hero with each branch first plays one run on each difficulty, and the second
// versions of the skills go with the harder one. `npm run balance` compares many more.
for (const [version, difficulty] of ['standard', 'heroic'].entries()) {
  test(`every hero can win on ${difficulty} with any branch first, and none is far faster`, async () => {
    const runs = BUILDS.filter(({ plan }) => plan.version === version).map((build) => ({ ...build, difficulty, seed: version + 1 }));
    const times = (await playAll(runs)).map(({ problem, learned, seconds }, index) => {
      const { label, seed } = runs[index];
      assert.equal(problem, undefined, `${label} in crypt ${seed}: ${problem}`);
      // Animals take the place of skills.
      const { forms } = roster[runs[index].heroId];
      assert.ok(learned >= (forms ? 5 : 9), `${label} in crypt ${seed} learned only ${learned} skills`);
      return { label, seconds };
    });
    times.sort((first, second) => first.seconds - second.seconds);
    if (process.env.SHOW_TIMES) console.log(difficulty, times.map(({ label, seconds }) => `${label} ${seconds.toFixed(0)}`).join('\n'));
    const [fastest, slowest] = [times[0], times.at(-1)];
    assert.ok(
      slowest.seconds / fastest.seconds < 1.75,
      `${slowest.label} takes ${slowest.seconds.toFixed(0)} s, ${fastest.label} ${fastest.seconds.toFixed(0)} s`,
    );
  });
}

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
