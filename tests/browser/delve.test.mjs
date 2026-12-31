import { strict as assert } from 'node:assert';
import { availableParallelism } from 'node:os';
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

// Each hero keeps about one processor busy.
const atOnce = Math.max(2, Math.min(heroIds.length, availableParallelism()));

describe('the whole delve', { concurrency: atOnce }, () => {
  heroIds.forEach((heroId, heroIndex) => {
    const hero = roster[heroId];
    test(`the ${hero.name} can walk from the village through crypt, forest, and shore, and take the crown home`, { timeout: FIGHT_EVERY_ROOM ? 900_000 : 300_000 }, async () => {
      await withBrowserPage(async ({ page, origin }) => {
        const game = await openGame(page, `${origin}/?e2e&seed=${heroIndex + 1}`);
        await game.chooseHero(heroId);
        await game.closeEyes();
        const clear = () => page.evaluate(() => window.__cryptTest.clearRoom());
        const play = {
          // They may be at the far end of their round when the hero arrives.
          talkTo: async ({ role }) => {
            const { name } = WORLD_DATA.town.npcs.find((npc) => npc.role === role);
            for (let wait = 0; wait < 60 && !(await page.locator('#interaction').textContent()).includes(name); wait += 1) await game.frames(4);
            await game.pressUntil('e', ({ lastInteraction }) => lastInteraction?.id === name, `speak with ${name}`);
          },
          // The way they open may still have to be built, and the end takes its time.
          tick: async ({ delta, leadsTo }) => {
            for (let tries = 0; tries < 200 && (await game.view()).mode !== leadsTo; tries += 1) await game.frames(delta * 20);
            assert.equal((await game.view()).mode, leadsTo);
          },
          openGate: ({ corridorId }) => game.openGate(corridorId),
          moveTo: (target) => game.walkTo(target),
          clearRoom: ({ roomId }) => (fightsIn(roomId, heroIndex) ? game.fight() : clear()),
          fight: ({ roomId }) => (FIGHT_EVERY_ROOM || roomId === 'wardenKeep' ? game.fight() : clear()),
          interact: ({ kind, id }) => (kind === 'chest' ? game.openChest(id) : game.takePassage(id)),
        };
        // At the end of a road the next place is built behind a card, and nobody can go on
        // before it is gone. The last step of the forest leads home, for one.
        const untilOpen = async () => {
          const isOpen = () => page.evaluate(() => document.querySelector('#loading').classList.contains('is-hidden'));
          const giveUp = Date.now() + 60_000;
          while (!await isOpen()) {
            assert.ok(Date.now() < giveUp, 'the card never went away');
            await game.frames(4);
          }
        };
        for (const step of DELVE_STEPS) {
          await untilOpen();
          // The quick version leaves the champions alone, as a player may.
          if (step.champion && !FIGHT_EVERY_ROOM) continue;
          await play[step.type](step);
          // Only fights earn points.
          if (step.type === 'clearRoom' || step.type === 'fight') await game.spendPoints({ branches: [0, 1, 2].map((offset) => (heroIndex + offset) % 3), version: heroIndex % 2 });
        }

        const result = await game.view();
        assert.equal(result.finished, true);
        assert.equal(result.objectives.complete, true);
        assert.equal(result.mode, 'town');
        assert.equal(await page.locator('#end-title').textContent(), 'The crown is back.');
        assert.deepEqual(result.windowRuntimeErrors, []);
      });
    });
  });
});
