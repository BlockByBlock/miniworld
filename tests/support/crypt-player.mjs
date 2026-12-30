// Plays whole runs for tests/hero-balance.test.mjs, a few at a time on their own
// threads. Runs do not depend on each other, so the order makes no difference.
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { runDelve } from '../../src/game/delve-route.js';
import { createGameCore } from '../../src/game/game-core.js';

// Fights every room with real abilities, noticing two of every three marks on
// the floor. Nobody dodges while an ability winds up and furniture is missing,
// so this compares heroes with each other; it does not say how hard the game is.
function play({ heroId, plan, difficulty, seed, retries = 0 }) {
  const core = createGameCore({ seed });
  core.startNewGame();
  core.setHero(heroId);
  core.setDifficulty(difficulty);
  // How much was learned by the time each chest was opened.
  const learnedAt = {};
  const falls = [];
  runDelve(core, {
    everyRoom: true,
    champions: true,
    plan,
    retries,
    onFall: (roomId) => falls.push(roomId),
    onStep: (step) => { if (step.kind === 'chest') learnedAt[step.id] = core.describe().hero.learned.length; },
  });
  const { elapsed, hero, enemies } = core.describe();
  return {
    falls, seconds: elapsed, learned: hero.learned.length, learnedAt, standing: enemies.filter(({ dead, calledBy }) => !dead && !calledBy).length,
  };
}

if (!isMainThread) {
  parentPort.on('message', (run) => {
    try {
      parentPort.postMessage(play(run));
    } catch (error) {
      parentPort.postMessage({ problem: error.message });
    }
  });
}

// Answers in the order of the runs. One that fails has a `problem` instead.
export async function playAll(runs) {
  const results = [];
  let next = 0;
  const playSome = () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url));
    let index;
    const start = () => {
      index = next;
      next += 1;
      if (index < runs.length) worker.postMessage(runs[index]);
      else worker.terminate().then(resolve);
    };
    worker.on('message', (result) => {
      results[index] = result;
      start();
    });
    worker.on('error', reject);
    start();
  });
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), runs.length) }, playSome));
  return results;
}
