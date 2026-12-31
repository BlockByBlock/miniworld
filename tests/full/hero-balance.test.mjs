// Plays 30 whole games, which is half of the time of all the quick tests. So this runs with
// `npm test`, and not with every change. `npm run balance` shows the same and more.
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { WORLD_DATA } from '../../src/world-data.js';
import { BUILDS, playAll } from '../support/crypt-player.mjs';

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
