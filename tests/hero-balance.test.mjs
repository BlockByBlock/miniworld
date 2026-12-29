import { strict as assert } from 'node:assert';
import test from 'node:test';

import { DELVE_STEPS, runDelve } from '../src/game/delve-route.js';
import { createGameCore } from '../src/game/game-core.js';
import { WORLD_DATA } from '../src/world-data.js';

const { roster } = WORLD_DATA.heroes;

// Fights every room with real abilities, noticing two of every three marks on
// the floor. Nobody dodges while an ability winds up and furniture is missing,
// so this compares heroes with each other; it does not say how hard the game is.
function play(heroId, signatureId, branches, { difficulty, seed }) {
  const core = createGameCore({ seed });
  core.startNewGame();
  core.setHero(heroId, { signatureId });
  core.setDifficulty(difficulty);
  runDelve(core, { everyRoom: true, champions: true, branches });
  const { elapsed, hero } = core.describe();
  return { seconds: elapsed, learned: hero.learned.length };
}

const builds = Object.entries(roster).flatMap(([heroId, hero]) => hero.signatures.flatMap(({ id }) => (
  [[0, 1, 2], [1, 2, 0], [2, 0, 1]].map((branches) => ({ heroId, signatureId: id, branches, label: `${heroId}/${id}/${hero.tree[branches[0]].name}` })))));

for (const difficulty of ['standard', 'heroic']) {
  test(`every hero can win on ${difficulty} with any branch first, and none is far faster`, () => {
    const times = [];
    for (const { heroId, signatureId, branches, label } of builds) {
      for (const seed of [1, 2]) {
        try {
          const { seconds, learned } = play(heroId, signatureId, branches, { difficulty, seed });
          assert.ok(learned >= 9, `learned only ${learned} skills`);
          times.push({ label, seconds });
        } catch (error) {
          assert.fail(`${label} in crypt ${seed}: ${error.message}`);
        }
      }
    }
    times.sort((first, second) => first.seconds - second.seconds);
    if (process.env.SHOW_TIMES) console.log(difficulty, times.map(({ label, seconds }) => `${label} ${seconds.toFixed(0)}`).join('\n'));
    const [fastest, slowest] = [times[0], times.at(-1)];
    assert.ok(
      slowest.seconds / fastest.seconds < 1.75,
      `${slowest.label} takes ${slowest.seconds.toFixed(0)} s, ${fastest.label} ${fastest.seconds.toFixed(0)} s`,
    );
  });
}

test('each champion falls to every hero, and the first seal comes with a few skills learned', () => {
  for (const [heroId, { signatures: [{ id }] }] of Object.entries(roster)) {
    const core = createGameCore({ seed: 3 });
    core.startNewGame();
    core.setHero(heroId, { signatureId: id });
    const learnedAt = {};
    runDelve(core, {
      everyRoom: true,
      champions: true,
      onStep: (step) => { if (step.kind === 'chest') learnedAt[step.id] = core.describe().hero.learned.length; },
    });
    assert.equal(core.describe().enemies.some(({ dead, calledBy }) => !dead && !calledBy), false, 'nobody was left standing');
    assert.ok(learnedAt['west-seal'] >= 4 && learnedAt['east-seal'] > learnedAt['west-seal'], `${heroId}: ${JSON.stringify(learnedAt)}`);
  }
  assert.ok(DELVE_STEPS.filter(({ champion }) => champion).length > 0);
});
