import { strict as assert } from 'node:assert';
import test from 'node:test';
import { SCENES, sceneSave } from '../src/game/scenes.js';
import { isValidCheckpoint, storyFromCheckpoint } from '../src/save-game.js';
import { WORLD_DATA } from '../src/world-data.js';
import { planRun } from '../src/game/crypt-plan.js';

test('every room and every stop in the village is a scene the game can open', () => {
  for (const name of SCENES) {
    const save = sceneSave(name);
    assert.ok(isValidCheckpoint(save, WORLD_DATA), `the game would refuse ${name}`);
    if (!WORLD_DATA.roomById.has(name)) {
      assert.equal(storyFromCheckpoint(save).inTown, true);
      continue;
    }
    assert.equal(save.roomId, name);
    // Whoever lives there is still standing.
    const living = planRun(WORLD_DATA, 1).filter(({ roomId, id }) => roomId === name && save.deadEnemies.includes(id));
    assert.deepEqual(living, [], `${name} was cleared already`);
  }
});

test('a scene keeps the hero, the crypt, and the difficulty it is asked for', () => {
  const save = sceneSave('shoreWreck', { heroId: 'mage', difficulty: 'heroic', seed: 5, champions: true });
  assert.deepEqual([save.heroId, save.difficulty, save.seed, save.chapter], ['mage', 'heroic', 5, 'shore']);
  assert.ok(save.learned.length > 6 && save.equippedSlot !== null, 'someone this far has learned and found a lot');
  assert.ok(WORLD_DATA.items[save.inventory[save.equippedSlot]].kind === 'equipment');
  assert.throws(() => sceneSave('shoreHarbour'), /no scene called shoreHarbour.*shoreHarbor/);
  // Points go into the branch it is asked for first, down to its last skill.
  assert.ok(sceneSave('shoreWreck', { branch: 'Juggernaut' }).learned.includes('ground_slam'));
  assert.ok(!sceneSave('shoreWreck', { branch: 'Paladin' }).learned.includes('ground_slam'));
  assert.throws(() => sceneSave('shoreWreck', { branch: 'Fire' }), /no branch called Fire.*Duelist, Juggernaut, Paladin/);
  // Its ultimate comes with them, unless somebody wants to see it unlock.
  const ultimateAt = (name, options) => sceneSave(name, { branch: 'Juggernaut', ...options }).ultimateId;
  assert.deepEqual([ultimateAt('shoreWreck'), ultimateAt('shoreWreck', { hasUltimate: false }), ultimateAt('westCourt')], ['heavenHammer', null, null]);
  // And into one of the two versions of every skill.
  const versions = [0, 1].map((version) => sceneSave('shoreWreck', { branch: 'Juggernaut', version }).learned.find((entry) => entry.startsWith('charge_again.')));
  assert.deepEqual(versions, ['charge_again.and_once_more', 'charge_again.harder_back']);
});
