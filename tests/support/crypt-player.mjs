// Plays whole runs for the two hero-balance.test.mjs and tools/balance.mjs, a few at a time
// on their own threads. Runs do not depend on each other, so the order makes no difference.
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { runDelve } from '../../src/game/delve-route.js';
import { createGameCore } from '../../src/game/game-core.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { playDruid } from './druid-player.mjs';

// Nature is made for somebody with an animal, and Blood hits hardest when it is badly hurt,
// so whoever plays it drinks late, but with twenty drafts in the bag not at the last moment.
const FIRST_ANIMALS = { Nature: ['wolf', 'bull'] };
const THIRST = { Blood: 0.4 };

// Everyone with each branch first, and with either version of every skill.
export const BUILDS = Object.entries(WORLD_DATA.heroes.roster).flatMap(([heroId, hero]) => [[0, 1, 2], [1, 2, 0], [2, 0, 1]].flatMap((branches) => {
  const { name } = hero.tree[branches[0]];
  return [0, 1].map((version) => ({
    heroId, name, thirst: THIRST[name], plan: { branches, version, first: [FIRST_ANIMALS[name]?.[version]].filter(Boolean) }, label: `${heroId}/${name}/${version + 1}`,
  }));
}));

// Somebody who mixes: every skill of the first row of their own branch, then those of both
// others, and only then the rest. Nobody turns into half an animal, so there is no Druid.
export const MIXED_BUILDS = BUILDS.filter(({ heroId }) => !WORLD_DATA.heroes.roster[heroId].forms).map((build) => {
  const { tree } = WORLD_DATA.heroes.roster[build.heroId];
  const first = build.plan.branches.flatMap((index) => tree[index].skills.filter(({ row }) => row === 0).map(({ id }) => id));
  return { ...build, plan: { ...build.plan, first }, label: `${build.label}/mixed` };
});

// Fights every room with real abilities, noticing two of every three marks on
// the floor. Nobody dodges while an ability winds up and furniture is missing,
// so this compares heroes with each other; it does not say how hard the game is.
function play({ heroId, plan, thirst, difficulty, seed }) {
  const core = createGameCore({ seed });
  core.startNewGame();
  core.setHero(heroId);
  core.setDifficulty(difficulty);
  // How much was learned by the time each chest was opened.
  const learnedAt = {};
  const fights = [];
  // A hero with several bodies takes more than keys to press.
  const druid = heroId === 'druid' ? playDruid(core, plan) : null;
  runDelve(druid?.core ?? core, {
    everyRoom: true,
    champions: true,
    plan,
    thirst,
    onStep(step, fought) {
      if (step.kind === 'chest') learnedAt[step.id] = core.describe().hero.learned.length;
      if (!fought) return;
      fights.push({ roomId: step.roomId, ...fought });
      druid?.rest();
    },
  });
  const { elapsed, hero, enemies } = core.describe();
  return {
    seconds: elapsed, learned: hero.learned.length, learnedAt, fights, standing: enemies.filter(({ dead, calledBy }) => !dead && !calledBy).length,
  };
}

if (!isMainThread) {
  parentPort.on('message', (run) => {
    try {
      parentPort.postMessage(play(run));
    } catch (error) {
      parentPort.postMessage({ problem: error.message, fights: [] });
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
