import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { DELVE_STEPS } from '../../src/game/delve-route.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

// `npm run test:playthrough` sets this to fight every room as every hero. The
// quick version fights only the Warden, as the Knight.
const FIGHT_EVERY_ROOM = process.env.FIGHT_EVERY_ROOM === '1';

// The headless delve ignores furniture and the ?e2e checkpoint teleports, so
// this is the check that a person can finish the shipped game.
const { roster, default: defaultHero } = WORLD_DATA.heroes;
// Two at a time, so four heroes take twice as long as one, not four times.
describe('the whole delve', { concurrency: 2 }, () => {
  for (const heroId of FIGHT_EVERY_ROOM ? Object.keys(roster) : [defaultHero]) {
    const hero = roster[heroId];
    test(`the ${hero.name} can walk the whole delve, beat the Warden, and win`, { timeout: FIGHT_EVERY_ROOM ? 1_800_000 : 300_000 }, async () => {
      await withBrowserPage(async ({ page, origin }) => {
        const game = await openGame(page, `${origin}/?e2e`);
        await game.chooseHero(heroId);
        const play = {
          talkTo: () => game.pressUntil('e', ({ lastInteraction }) => lastInteraction?.id === 'Ranger Rowan', 'speak with Rowan'),
          tick: ({ delta }) => game.frames(delta * 20),
          openGate: ({ corridorId }) => game.openGate(corridorId),
          moveTo: (target) => game.walkTo(target),
          clearRoom: () => (FIGHT_EVERY_ROOM ? game.fight() : page.evaluate(() => window.__cryptTest.clearRoom())),
          interact: async ({ chestId }) => {
            await game.openChest(chestId);
            if ((await game.view()).hero.talentOffered) await game.pickTalent(hero.talents[0].id);
          },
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
  }
});
