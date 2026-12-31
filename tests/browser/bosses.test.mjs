import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { PERFORMANCE_BUDGET, evaluateFrameBudget } from '../../src/optimization-contracts.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { PAGES_AT_ONCE } from './side-by-side.mjs';
import { openGame } from './player.mjs';

// Where each boss and champion waits.
const BIG_FIGHTS = {
  'crypt and forest': [
    ['westCourt', -26, -8], ['eastCourt', 28, -8], ['wardenKeep', 0, -57], ['forestStones', 34, -164],
    ['slagPit', -47, -28], ['reliquary', 53, -29], ['webCellar', 26, -39],
  ],
  shore: [
    ['shoreBurrow', -62, -249], ['shoreCamp', 1, -250], ['shoreHarbor', 65, -249], ['shorePowder', 65, -222],
    ['shoreReef', 96, -295], ['shoreWreck', -30, -294],
  ],
  'overrun village': [['ravenSquare', 0, -424]],
};

const FIRST_ROOMS = { shore: 'shoreLanding', 'overrun village': 'ravenRoad' };

const PROFILES = Object.entries(WORLD_DATA.encounters).flatMap(([roomId, [{ foes }]]) => foes
  .map(([key]) => ({ roomId, ...WORLD_DATA.enemyProfiles[key] })).filter(({ boss, champion }) => boss || champion));

// Pages that skip drawing still count programs, so this can watch for longer.
describe('no attack of any boss needs something the loading did not prepare', { concurrency: PAGES_AT_ONCE }, () => {
  for (const [place, fights] of Object.entries(BIG_FIGHTS)) test(place, { timeout: 120_000 }, () => watchBosses(place, fights));
});

async function watchBosses(place, fights) {
  await withBrowserPage(async ({ page, origin }) => {
    const problems = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
    const game = await openGame(page, `${origin}/?e2e${FIRST_ROOMS[place] ? `&scene=${FIRST_ROOMS[place]}` : ''}`);
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await game.frames(2);
    for (const [roomId, x, z] of fights) {
      await page.evaluate(([atX, atZ]) => window.__cryptTest.placeAt(atX, atZ), [x, z]);
      await game.frames(6);
      const before = await page.evaluate(() => window.__cryptTest.renderMetrics());
      assert.equal(before.roomId, roomId);
      await page.keyboard.press('w');
      const { moves, phases = [] } = PROFILES.find(({ roomId: home }) => home === roomId);
      const labels = await page.evaluate(async (shares) => {
        const seen = new Set();
        for (const share of shares) {
          window.__cryptTest.woundBoss(share);
          for (let step = 0; step < 20; step += 1) {
            window.__cryptTest.restoreHero();
            await window.__play.frames(9);
            for (const { label } of window.__cryptTest.snapshot({ onlyHere: true }).threats) seen.add(label);
          }
        }
        return [...seen];
      // Fresh, and then hurt enough for each of its changes.
      }, [1, ...phases.map(({ below }) => below - 0.02)]);
      const seen = labels.filter((label) => moves.some((move) => move.label === label));
      assert.ok(seen.length > phases.length, `${roomId} showed only ${seen}`);
      const after = await page.evaluate(() => window.__cryptTest.renderMetrics());
      const verdict = evaluateFrameBudget({
        ...after,
        programGrowth: after.programs - before.programs,
        geometryGrowth: after.geometries - before.geometries,
      }, PERFORMANCE_BUDGET);
      assert.equal(verdict.ok, true, `${roomId} budget violations: ${verdict.violations.join('; ')}`);
      await page.evaluate(() => window.__cryptTest.clearRoom());
    }
    assert.deepEqual(problems, []);
    // What a boss brings along has to compile for real.
  }, { peek: true });
}

test('the built-in ?e2e checkpoint passes', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    await page.goto(`${origin}/?e2e`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__gameReady === true);
    await page.evaluate(() => document.querySelector('[data-e2e-command="fast-checkpoint"]').click());
    const result = await page.waitForFunction(() => document.querySelector('#app').dataset.e2eResult);
    const { pass, assertions, error } = JSON.parse(await result.jsonValue());
    assert.equal(pass, true, error ?? JSON.stringify(assertions));
  });
});
