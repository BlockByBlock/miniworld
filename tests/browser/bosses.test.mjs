import { strict as assert } from 'node:assert';
import test from 'node:test';
import { PERFORMANCE_BUDGET, evaluateFrameBudget } from '../../src/optimization-contracts.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

// Where each boss and champion waits.
const BIG_FIGHTS = [
  ['westCourt', -26, -8], ['eastCourt', 28, -8], ['wardenKeep', 0, -57], ['forestStones', 34, -164],
  ['slagPit', -47, -28], ['reliquary', 53, -29], ['webCellar', 26, -39],
];

const PROFILES = Object.entries(WORLD_DATA.encounters).flatMap(([roomId, [{ foes }]]) => foes
  .map(([key]) => ({ roomId, ...WORLD_DATA.enemyProfiles[key] })).filter(({ boss, champion }) => boss || champion));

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
      const { moves, phases = [] } = PROFILES.find(({ roomId: home }) => home === roomId);
      const own = new Set(moves.map(({ label }) => label));
      const seen = new Set();
      // Fresh, and then hurt enough for each of its changes.
      for (const share of [1, ...phases.map(({ below }) => below - 0.02)]) {
        await page.evaluate((left) => window.__cryptTest.woundBoss(left), share);
        for (let step = 0; step < 20; step += 1) {
          await page.evaluate(() => window.__cryptTest.restoreHero());
          await game.frames(9);
          const { threats } = await game.view({ onlyHere: true });
          for (const { label } of threats) if (own.has(label)) seen.add(label);
        }
      }
      assert.ok(seen.size > phases.length, `${roomId} showed only ${[...seen]}`);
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
