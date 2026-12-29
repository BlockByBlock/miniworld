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
  const save = sceneSave('shoreWreck', { heroId: 'mage', signatureId: 'glacialNova', difficulty: 'heroic', seed: 5, champions: true });
  assert.deepEqual([save.heroId, save.signatureId, save.difficulty, save.seed, save.chapter], ['mage', 'glacialNova', 'heroic', 5, 'shore']);
  assert.ok(save.learned.length > 6 && save.equippedSlot !== null, 'someone this far has learned and found a lot');
  assert.ok(WORLD_DATA.items[save.inventory[save.equippedSlot]].kind === 'equipment');
  assert.throws(() => sceneSave('shoreHarbour'), /no scene called shoreHarbour.*shoreHarbor/);
  // Points go into the branch it is asked for first, down to its last skill.
  assert.ok(sceneSave('shoreWreck', { branch: 'Shield' }).learned.includes('last_stand'));
  assert.ok(!sceneSave('shoreWreck', { branch: 'Banner' }).learned.includes('last_stand'));
  assert.throws(() => sceneSave('shoreWreck', { branch: 'Fire' }), /no branch called Fire.*Blade, Shield, Banner/);
});
