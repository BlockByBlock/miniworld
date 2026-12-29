import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { DELVE_STEPS } from '../../src/game/delve-route.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

// `npm run test:playthrough` sets this to fight for real in every room, and every
// boss as every hero. The quick version fights only the Warden, as the Knight.
const FIGHT_EVERY_ROOM = process.env.FIGHT_EVERY_ROOM === '1';

// The headless delve ignores furniture and the ?e2e checkpoint teleports, so
// this is the check that a person can finish the shipped game.
const { roster, default: defaultHero } = WORLD_DATA.heroes;
const heroIds = FIGHT_EVERY_ROOM ? Object.keys(roster) : [defaultHero];
// Ordinary rooms take turns, so each is fought by two heroes in two different
// crypts, and each hero fights half of them.
const ordinaryRooms = DELVE_STEPS.filter(({ type }) => type === 'clearRoom').map(({ roomId }) => roomId);
const fightsIn = (roomId, heroIndex) => FIGHT_EVERY_ROOM && ordinaryRooms.indexOf(roomId) % 2 === heroIndex % 2;

// Two at a time, so four heroes take twice as long as one, not four times.
describe('the whole delve', { concurrency: 2 }, () => {
  heroIds.forEach((heroId, heroIndex) => {
    const hero = roster[heroId];
    test(`the ${hero.name} can walk from the village through crypt and forest and home, and win`, { timeout: FIGHT_EVERY_ROOM ? 900_000 : 300_000 }, async () => {
      await withBrowserPage(async ({ page, origin }) => {
        const game = await openGame(page, `${origin}/?e2e&seed=${heroIndex + 1}`);
        await page.evaluate(() => window.__cryptTest.closeEyes());
        await game.chooseHero(heroId);
        const clear = () => page.evaluate(() => window.__cryptTest.clearRoom());
        const play = {
          // He may be at the far end of his round when the hero arrives.
          talkTo: async () => {
            for (let wait = 0; wait < 60 && !/Rowan/.test(await page.locator('#interaction').textContent()); wait += 1) await game.frames(4);
            await game.pressUntil('e', ({ lastInteraction }) => lastInteraction?.id === 'Ranger Rowan', 'speak with Rowan');
          },
          tick: ({ delta }) => game.frames(delta * 20),
          openGate: ({ corridorId }) => game.openGate(corridorId),
          moveTo: (target) => game.walkTo(target),
          clearRoom: ({ roomId }) => (fightsIn(roomId, heroIndex) ? game.fight() : clear()),
          fight: ({ roomId }) => (FIGHT_EVERY_ROOM || roomId === 'wardenKeep' ? game.fight() : clear()),
          interact: ({ kind, id }) => (kind === 'chest' ? game.openChest(id) : game.takePassage(id)),
        };
        for (const step of DELVE_STEPS) {
          // The quick version leaves the champions alone, as a player may.
          if (step.champion && !FIGHT_EVERY_ROOM) continue;
          await play[step.type](step);
          await game.spendPoints([heroIndex % 3, (heroIndex + 1) % 3, (heroIndex + 2) % 3]);
        }

        const result = await game.view();
        assert.equal(result.finished, true);
        assert.equal(result.objectives.complete, true);
        assert.equal(await page.locator('#end-title').textContent(), 'Home before dawn.');
        assert.deepEqual(result.windowRuntimeErrors, []);
      });
    });
  });
});
