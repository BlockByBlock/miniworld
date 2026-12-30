import { strict as assert } from 'node:assert';
import test from 'node:test';

import { DELVE_STEPS } from '../src/game/delve-route.js';
import { WORLD_DATA } from '../src/world-data.js';
import { playAll } from './support/crypt-player.mjs';

const { roster } = WORLD_DATA.heroes;

// Each branch first, with either version of every skill.
const builds = Object.entries(roster).flatMap(([heroId, hero]) => [[0, 1, 2], [1, 2, 0], [2, 0, 1]].flatMap((branches) => (
  [0, 1].map((version) => ({ heroId, plan: { branches, version }, label: `${heroId}/${hero.tree[branches[0]].name}/${version + 1}` })))));

for (const difficulty of ['standard', 'heroic']) {
  test(`every hero can win on ${difficulty} with any branch first, and none is far faster`, async () => {
    const runs = builds.flatMap((build) => [1, 2].map((seed) => ({ ...build, difficulty, seed })));
    const times = (await playAll(runs)).map(({ problem, learned, seconds }, index) => {
      const { label, seed } = runs[index];
      assert.equal(problem, undefined, `${label} in crypt ${seed}: ${problem}`);
      const { unfinished } = roster[runs[index].heroId];
      assert.ok(unfinished || learned >= 9, `${label} in crypt ${seed} learned only ${learned} skills`);
      return { label, seconds };
    });
    times.sort((first, second) => first.seconds - second.seconds);
    if (process.env.SHOW_TIMES) console.log(difficulty, times.map(({ label, seconds }) => `${label} ${seconds.toFixed(0)}`).join('\n'));
    // Whoever still has skills to come is slower for now, but wins all the same.
    const compared = times.filter(({ label }) => !roster[label.split('/')[0]].unfinished);
    const [fastest, slowest] = [compared[0], compared.at(-1)];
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
    if (!roster[heroId].unfinished) assert.ok(learnedAt['west-seal'] >= 4 && learnedAt['east-seal'] > learnedAt['west-seal'], `${heroId}: ${JSON.stringify(learnedAt)}`);
  });
  assert.ok(DELVE_STEPS.filter(({ champion }) => champion).length > 0);
});
