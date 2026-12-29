import { strict as assert } from 'node:assert';
import test from 'node:test';
import { PERFORMANCE_BUDGET, evaluateFrameBudget } from '../../src/optimization-contracts.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

// Where each boss and champion waits.
const BIG_FIGHTS = [
  ['westCourt', -26, -8], ['eastCourt', 28, -8], ['wardenKeep', 0, -57], ['forestStones', 34, -164],
  ['slagPit', -47, -28], ['reliquary', 53, -29], ['webCellar', 26, -39],
];

// Pages that skip drawing still count programs, so this can watch for longer.
test('no attack of any boss needs something startup did not prepare', { timeout: 120_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const problems = [];
    page.on('pageerror', (error) => problems.push(error.message));
    const game = await openGame(page, `${origin}/?e2e`);
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await game.frames(2);
    for (const [roomId, x, z] of BIG_FIGHTS) {
      await page.evaluate(([atX, atZ]) => window.__cryptTest.placeAt(atX, atZ), [x, z]);
      await game.frames(6);
      const before = await page.evaluate(() => window.__cryptTest.renderMetrics());
      assert.equal(before.roomId, roomId);
      await page.keyboard.press('w');
      const seen = new Set();
      for (let step = 0; step < 24; step += 1) {
        await page.evaluate(() => window.__cryptTest.restoreHero());
        await game.frames(9);
        const { threats } = await game.view({ onlyHere: true });
        for (const { label } of threats) seen.add(label);
      }
      assert.ok(seen.size > 0, `nobody in ${roomId} announced an attack`);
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
  });
});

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
