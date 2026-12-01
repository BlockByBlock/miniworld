import { strict as assert } from 'node:assert';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { WORLD_DATA } from '../../src/world-data.js';

test('entering a room mounts alternate closed corridors on the current wall', { timeout: 60_000 }, async () => {
  const server = await createServer({
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  let browser;
  try {
    await server.listen();
    const { port } = server.httpServer.address();
    const origin = `http://127.0.0.1:${port}`;
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    const world = structuredClone(WORLD_DATA.raw);
    world.corridors.push({
      id: 'north-side-corridor',
      connects: ['hub', 'northHall'],
      bounds: { minX: -11, maxX: -5, minZ: -4, maxZ: 2 },
    });
    await page.route('**/src/data/world.json*', (route) => route.fulfill({
      contentType: 'application/javascript',
      body: `export default ${JSON.stringify(world)};`,
    }));

    await page.goto(`${origin}/?e2e`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__gameReady === true);
    await page.locator('#loading').waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      window.__cryptTest.enterDungeon();
      window.__cryptTest.placeAt(0, -10);
      window.__cryptTest.clearRoom();
      window.__cryptTest.placeAt(-8, -5.8);
      window.__cryptWalkTarget = { x: -8, z: -2 };
    });
    // Walking south while closed must advance to and stop at northHall's wall (z = -4).
    const blocked = await page.evaluate(async () => {
      for (let frames = 0; frames < 12; frames += 1) {
        await new Promise((resolve) => window.requestAnimationFrame(resolve));
      }
      window.__cryptWalkTarget = null;
      return window.__cryptTest.snapshot();
    });
    assert.equal(blocked.roomId, 'northHall');
    assert.ok(
      blocked.position.z > -5.5 && blocked.position.z < -4.5,
      `expected closed gate to block at z=-4, got z=${blocked.position.z}`,
    );

    await page.waitForFunction(() => /bell hub/i.test(document.querySelector('#interaction')?.textContent ?? ''));
    await page.keyboard.press('e');
    await page.evaluate(() => {
      window.__cryptWalkTarget = { x: -8, z: 3.5 };
    });
    await page.waitForFunction(() => window.__cryptTest.snapshot().roomId === 'hub');
    const crossed = await page.evaluate(() => {
      window.__cryptWalkTarget = null;
      return window.__cryptTest.snapshot();
    });
    assert.equal(crossed.gates.find((gate) => gate.corridorId === 'north-side-corridor')?.open, false);
    assert.deepEqual(crossed.windowRuntimeErrors, []);
  } finally {
    await browser?.close();
    await server.close();
  }
});
