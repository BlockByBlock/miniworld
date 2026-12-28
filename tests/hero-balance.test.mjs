import { strict as assert } from 'node:assert';
import test from 'node:test';

import { DELVE_STEPS, fight, spendPoints } from '../src/game/delve-route.js';
import { createGameCore } from '../src/game/game-core.js';
import { WORLD_DATA } from '../src/world-data.js';

const { roster } = WORLD_DATA.heroes;

// Fights every room with real abilities. Headless foes stand still and the
// player never dodges, so this compares heroes with each other; it does not
// say how hard the game is.
function fightThrough(heroId, signatureId, branches, difficulty) {
  const core = createGameCore();
  core.startNewGame();
  core.setHero(heroId, { signatureId });
  core.setDifficulty(difficulty);
  let seconds = 0;
  for (const step of DELVE_STEPS) {
    if (step.type === 'talkTo') core.talkTo(step.role);
    else if (step.type === 'tick') core.tick(step.delta);
    else if (step.type === 'openGate') core.openGate(step.corridorId);
    else if (step.type === 'moveTo') core.moveTo(step.x, step.z);
    else if (step.type === 'interact') {
      core.moveTo(...WORLD_DATA.chests.find(({ id }) => id === step.chestId).position);
      while (core.interact().kind === 'loot');
    } else {
      const { enemies, elapsed } = core.describe();
      const roomId = step.roomId ?? 'wardenKeep';
      const foes = enemies.filter((enemy) => !enemy.dead && enemy.roomId === roomId).map(({ id }) => id);
      if (!fight(core, foes)) return { finished: false, roomId };
      seconds += core.describe().elapsed - elapsed;
    }
    spendPoints(core, branches);
  }
  const { finished, hero } = core.describe();
  return { finished, seconds, learned: hero.learned.length };
}

for (const difficulty of Object.keys(WORLD_DATA.difficulties)) {
  test(`every hero can win on ${difficulty} with any branch first, and none is far faster`, () => {
    const times = [];
    for (const [heroId, hero] of Object.entries(roster)) {
      for (const { id: signatureId } of hero.signatures) {
        for (const branches of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
          const label = `${heroId}/${signatureId}/${hero.tree[branches[0]].name}`;
          const { finished, roomId, seconds, learned } = fightThrough(heroId, signatureId, branches, difficulty);
          assert.equal(finished, true, `${label} fell in ${roomId}`);
          assert.ok(learned >= 8, `${label} learned only ${learned} skills`);
          times.push({ label, seconds });
        }
      }
    }
    times.sort((first, second) => first.seconds - second.seconds);
    if (process.env.SHOW_TIMES) console.log(difficulty, times.map(({ label, seconds }) => `${label} ${seconds.toFixed(0)}`).join('\n'));
    const [fastest, slowest] = [times[0], times.at(-1)];
    assert.ok(
      slowest.seconds / fastest.seconds < 1.6,
      `${slowest.label} takes ${slowest.seconds.toFixed(0)} s, ${fastest.label} ${fastest.seconds.toFixed(0)} s`,
    );
  });
}
