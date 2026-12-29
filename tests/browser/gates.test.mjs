import { strict as assert } from 'node:assert';
import test from 'node:test';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';

test('entering a room mounts alternate closed corridors on the current wall', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const world = structuredClone(WORLD_DATA.raw);
    // This is about walls, so nobody needs a seal here.
    const corridor = (id) => world.corridors.find((candidate) => candidate.id === id);
    delete corridor('north-corridor').needs;
    corridor('archive-corridor').needs = 'both-seals';
    world.corridors.push({
      id: 'north-side-corridor',
      connects: ['hub', 'northHall'],
      bounds: { minX: -11, maxX: -5, minZ: -14, maxZ: -4 },
    });
    await page.route('**/src/data/world.json*', (route) => route.fulfill({
      contentType: 'application/javascript',
      body: `export default ${JSON.stringify(world)};`,
    }));

    await page.goto(`${origin}/?e2e`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__gameReady === true);
    await page.locator('#loading').waitFor({ state: 'hidden' });
    async function walkBriefly(target) {
      return page.evaluate(async (walkTarget) => {
        window.__cryptWalkTarget = walkTarget;
        let simSeconds = 0;
        let previous = performance.now();
        while (simSeconds < 0.45) {
          await new Promise((resolve) => window.requestAnimationFrame(resolve));
          const now = performance.now();
          simSeconds += Math.min((now - previous) / 1000, 0.05);
          previous = now;
        }
        window.__cryptWalkTarget = null;
        return window.__cryptTest.snapshot();
      }, target);
    }

    await page.evaluate(() => {
      window.__cryptTest.enterDungeon();
      window.__cryptTest.placeAt(0, -19);
      window.__cryptTest.clearRoom();
      window.__cryptTest.placeAt(-7.4, -13.8);
    });
    // Walking south while closed must advance to and stop at northHall's wall (z = -12).
    const blocked = await walkBriefly({ x: -7.4, z: -10 });
    assert.equal(blocked.roomId, 'northHall');
    assert.ok(
      blocked.position.z > -13.5 && blocked.position.z < -12.9,
      `expected mounted closed gate at z=-12 to block before z=-12.9, got z=${blocked.position.z}`,
    );

    // While crossing through an open corridor, a closed alternate corridor must still block from the far side.
    const openedMain = await page.evaluate(() => {
      const opened = window.__cryptTest.openGateById('north-corridor');
      window.__cryptTest.placeAt(-7.4, -5);
      return opened;
    });
    assert.equal(openedMain, true);
    const farSideBlocked = await walkBriefly({ x: -7.4, z: -10 });
    assert.equal(farSideBlocked.roomId, 'northHall');
    assert.ok(
      farSideBlocked.position.z > -5.5 && farSideBlocked.position.z < -5.05,
      `expected closed alternate corridor to block at hub wall (z=-6), got z=${farSideBlocked.position.z}`,
    );

    await page.evaluate(() => {
      window.__cryptTest.placeAt(-7.4, -13.5);
    });
    await page.waitForFunction(() => /bell hub/i.test(document.querySelector('#interaction')?.textContent ?? ''));
    await page.keyboard.press('e');
    await page.evaluate(() => {
      window.__cryptWalkTarget = { x: -7.4, z: -4 };
    });
    await page.waitForFunction(() => window.__cryptTest.snapshot().roomId === 'hub');
    const crossed = await page.evaluate(() => {
      window.__cryptWalkTarget = null;
      return window.__cryptTest.snapshot();
    });
    assert.equal(crossed.gates.find((gate) => gate.corridorId === 'north-side-corridor')?.open, false);
    assert.deepEqual(crossed.windowRuntimeErrors, []);
  });
});
