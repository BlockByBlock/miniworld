import { strict as assert } from 'node:assert';
import test from 'node:test';

import { getClassSkillTree, repairAllocation } from '../src/game/skill-tree.js';
import { WORLD_DATA } from '../src/world-data.js';
import { createRunTracker } from '../src/run-tracker.js';
import { CHECKPOINT_KEY, clearCheckpoint, readCheckpoint, writeCheckpoint } from '../src/save-game.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

const checkpoint = {
  roomId: 'westGate',
  position: { x: -26, z: 9 },
  discoveredRooms: ['entrance', 'hub', 'westGate'],
  playerHp: 64,
  inventory: ['healingDraft', 'emberCharm', null, null, null, null],
  equippedSlot: 1,
  seals: { west: false, east: false },
  archiveKey: false,
  openedChests: ['hub-cache'],
  deadEnemies: ['boneguard-captain'],
  loot: [{ itemId: 'frostRune', x: -24, z: 8 }],
  gates: [{ corridorId: 'entry-corridor', wallRoomId: 'hub', visibleFrames: ['entrance', 'hub'] }],
};

test('round-trips a checkpoint and clears it', () => {
  const storage = memoryStorage();
  writeCheckpoint(storage, checkpoint);
  assert.deepEqual(readCheckpoint(storage, WORLD_DATA), { ...checkpoint, version: 1 });
  for (const livingWardenThralls of [[], ['warden-thrall-east']]) {
    const withThralls = { ...checkpoint, livingWardenThralls };
    writeCheckpoint(storage, withThralls);
    assert.deepEqual(readCheckpoint(storage, WORLD_DATA), { ...withThralls, version: 1 });
  }
  const withStats = { ...checkpoint, runStats: createRunTracker().snapshot(12.5) };
  writeCheckpoint(storage, withStats);
  assert.deepEqual(readCheckpoint(storage, WORLD_DATA), { ...withStats, version: 1 });
  const withSkillsAndHeroic = {
    ...checkpoint,
    difficulty: 'heroic',
    skillAllocation: {
      classId: 'knight',
      oath: 'pyromancy',
      ranks: { core_vigor: 1, pyro_burn: 2 },
      choices: {},
    },
  };
  writeCheckpoint(storage, withSkillsAndHeroic);
  assert.deepEqual(readCheckpoint(storage, WORLD_DATA), { ...withSkillsAndHeroic, version: 1 });
  clearCheckpoint(storage);
  assert.equal(readCheckpoint(storage, WORLD_DATA), null);
});

test('discards checkpoints that do not match the current world', () => {
  const stale = [
    { ...checkpoint, version: 0 },
    { ...checkpoint, roomId: 'missingRoom' },
    { ...checkpoint, deadEnemies: ['missing-spawn'] },
    { ...checkpoint, openedChests: ['missing-chest'] },
    { ...checkpoint, livingWardenThralls: ['missing-thrall'] },
    { ...checkpoint, livingWardenThralls: null },
    { ...checkpoint, equippedSlot: 0 },
    { ...checkpoint, equippedSlot: '1' },
    { ...checkpoint, position: { x: 0, z: 9 } },
    { ...checkpoint, playerHp: 0 },
    { ...checkpoint, difficulty: 'nightmare' },
    { ...checkpoint, skillAllocation: null },
    { ...checkpoint, skillAllocation: { classId: 'missing', oath: 'vanguard', ranks: {}, choices: {} } },
    { ...checkpoint, skillAllocation: { classId: 'knight', oath: 'vanguard', ranks: [], choices: {} } },
    { ...checkpoint, runStats: null },
    { ...checkpoint, runStats: { ...createRunTracker().snapshot(12.5), healsUsed: -1 } },
    { ...checkpoint, gates: [{ corridorId: 'entry-corridor', wallRoomId: 'hub' }] },
  ];
  for (const value of stale) {
    const storage = memoryStorage();
    storage.setItem(CHECKPOINT_KEY, JSON.stringify({ ...value, version: value.version ?? 1 }));
    assert.equal(readCheckpoint(storage, WORLD_DATA), null, JSON.stringify(value).slice(0, 80));
  }
  const corrupt = memoryStorage();
  corrupt.setItem(CHECKPOINT_KEY, '{not json');
  assert.equal(readCheckpoint(corrupt, WORLD_DATA), null);
});

test('keeps the run when a rebalanced tree no longer fits the saved build', () => {
  const storage = memoryStorage();
  const skillAllocation = { classId: 'knight', oath: 'vanguard', ranks: { van_edge: 2, van_keystone: 1, removed_node: 1 }, choices: {} };
  writeCheckpoint(storage, { ...checkpoint, skillAllocation });
  const saved = readCheckpoint(storage, WORLD_DATA);
  assert.equal(saved.roomId, checkpoint.roomId);
  assert.deepEqual(repairAllocation(getClassSkillTree(WORLD_DATA), saved.skillAllocation).ranks, { van_edge: 2 });
});

test('treats blocked storage as no checkpoint', () => {
  const blocked = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
    removeItem() { throw new Error('blocked'); },
  };
  assert.equal(readCheckpoint(blocked, WORLD_DATA), null);
  assert.doesNotThrow(() => writeCheckpoint(blocked, checkpoint));
  assert.doesNotThrow(() => clearCheckpoint(blocked));
  assert.equal(readCheckpoint(null, WORLD_DATA), null);
});
