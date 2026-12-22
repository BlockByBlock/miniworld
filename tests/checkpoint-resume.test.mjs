import { strict as assert } from 'node:assert';
import test from 'node:test';
import { runDelve } from '../src/game/delve-route.js';
import { createGameCore } from '../src/game/game-core.js';
import { EXIT_POSITION } from '../src/game/world-rules.js';
import { WORLD_DATA } from '../src/world-data.js';

const { rooms, corridors } = WORLD_DATA.map;

// mulberry32: a failing seed in an assertion message reproduces its run.
function seededRandom(seed) {
  let value = seed;
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// Mostly plausible play, so runs reach deep rooms, with some nonsense mixed in.
function randomAction(random, view) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const roomCorridors = corridors.filter(({ connects }) => connects.includes(view.room));
  const roll = random();
  if (view.mode === 'town') return roll < 0.8 ? ['talkTo', 'Hunter'] : ['moveTo', random() * 30 - 15, random() * 30 - 15];
  if (view.objectives.complete && roll < 0.1) return ['moveTo', EXIT_POSITION.x, EXIT_POSITION.z];
  if (roll < 0.2) return ['openGate', pick(random() < 0.9 ? roomCorridors : corridors).id];
  if (roll < 0.5) {
    const next = pick(roomCorridors).connects.find((id) => id !== view.room);
    const goal = random() < 0.7 ? next : view.room;
    const { minX, maxX, minZ, maxZ } = rooms.find(({ id }) => id === goal);
    return ['moveTo', minX + random() * (maxX - minX), minZ + random() * (maxZ - minZ)];
  }
  if (roll < 0.6) {
    const near = pick([...WORLD_DATA.chests.map(({ position: [x, z] }) => ({ x, z })), ...view.loot]);
    return ['moveTo', near.x, near.z];
  }
  if (roll < 0.72) return ['interact'];
  if (roll < 0.8) return ['clearRoom', view.room];
  if (roll < 0.9) return ['useAction', pick(Object.keys(WORLD_DATA.actions)), pick(view.enemies).id];
  if (roll < 0.95) return [pick(['equip', 'consume']), Math.floor(random() * 7)];
  return ['tick', random() * 2];
}

// One start per step of the winning route, because random play alone never
// earns both seals. The step index doubles as the run's seed.
const starts = (() => {
  const core = createGameCore();
  core.startNewGame();
  const checkpoints = [core.saveCheckpoint()];
  runDelve(core, { onStep: () => checkpoints.push(core.saveCheckpoint()) });
  return checkpoints;
})();

function coreAt(checkpoint) {
  const core = createGameCore();
  core.loadCheckpoint(checkpoint);
  return core;
}

test('a checkpoint taken anywhere resumes into the same future', () => {
  starts.forEach((start, seed) => {
    const random = seededRandom(seed);
    const core = coreAt(start);
    const act = () => {
      const action = randomAction(random, core.describe());
      core[action[0]](...action.slice(1));
      return action;
    };
    for (let turn = 0; turn < 20; turn += 1) act();
    const resumed = coreAt(core.saveCheckpoint());
    for (let turn = 0; turn < 20; turn += 1) {
      const [name, ...args] = act();
      resumed[name](...args);
    }
    assert.deepEqual(resumed.saveCheckpoint(), core.saveCheckpoint(), `seed ${seed}`);
  });
});
