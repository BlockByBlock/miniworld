import { strict as assert } from 'node:assert';
import test from 'node:test';
import { DELVE_STEPS } from '../../src/game/delve-route.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

// `npm run test:playthrough` sets this to fight every room instead of only the
// Warden's, which takes more than twice as long.
const FIGHT_EVERY_ROOM = process.env.FIGHT_EVERY_ROOM === '1';

// The headless delve ignores furniture and the ?e2e checkpoint teleports, so
// this is the check that a person can finish the shipped game.
test('a player can walk the whole delve, beat the Warden, and win', { timeout: FIGHT_EVERY_ROOM ? 1_800_000 : 300_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e`);
    const play = {
      talkTo: () => game.pressUntil('e', ({ lastInteraction }) => lastInteraction?.id === 'Ranger Rowan', 'speak with Rowan'),
      tick: ({ delta }) => game.frames(delta * 20),
      openGate: ({ corridorId }) => game.openGate(corridorId),
      moveTo: (target) => game.walkTo(target),
      clearRoom: () => (FIGHT_EVERY_ROOM ? game.fight() : page.evaluate(() => window.__cryptTest.clearRoom())),
      interact: ({ chestId }) => game.openChest(chestId),
      kill: () => game.fight(),
    };
    for (const step of DELVE_STEPS) await play[step.type](step);

    const result = await game.view();
    assert.equal(result.finished, true);
    assert.equal(result.objectives.complete, true);
    assert.equal(await page.locator('#end-title').textContent(), 'The path is clear.');
    assert.deepEqual(result.windowRuntimeErrors, []);
  });
});
