import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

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
      executablePath: process.env.CHROMIUM_PATH,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    const world = JSON.parse(readFileSync('src/data/world.json', 'utf8'));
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
      window.__cryptTest.placeAt(-8, -5.2);
    });
    await page.waitForFunction(() => /bell hub/i.test(document.querySelector('#interaction')?.textContent ?? ''));
    await page.keyboard.press('e');
    const snapshot = await page.evaluate(() => window.__cryptTest.snapshot());
    assert.equal(snapshot.gates.find((gate) => gate.corridorId === 'north-side-corridor')?.open, true);
    assert.deepEqual(snapshot.windowRuntimeErrors, []);
  } finally {
    await browser?.close();
    await server.close();
  }
});
