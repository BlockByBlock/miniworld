import { strict as assert } from 'node:assert';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CHECKPOINT_KEY, CHECKPOINT_VERSION } from '../../src/save-game.js';
import { WORLD_DATA } from '../../src/world-data.js';

test('reload preserves the surviving Warden Thrall and keeps the spoils warded', { timeout: 60_000 }, async () => {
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
    const save = {
      version: CHECKPOINT_VERSION,
      roomId: 'wardenKeep',
      position: { x: 0, z: -46 },
      discoveredRooms: WORLD_DATA.rooms.map(({ id }) => id),
      playerHp: WORLD_DATA.player.maxHp,
      inventory: Array(6).fill(null),
      equippedSlot: null,
      seals: { west: true, east: true },
      archiveKey: true,
      openedChests: ['west-seal', 'east-seal', 'archive-key'],
      deadEnemies: WORLD_DATA.enemySpawns.map(({ id }) => id),
      livingWardenThralls: ['warden-thrall-east'],
      loot: [],
      gates: WORLD_DATA.corridors.map(({ id, connects }) => ({
        corridorId: id,
        wallRoomId: connects[1],
        visibleFrames: connects,
      })),
    };
    // Seed storage once in a clean context. Reload then uses the game's own save.
    await page.route(`${origin}/checkpoint-fixture`, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
    await page.goto(`${origin}/checkpoint-fixture`);
    await page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
      key: CHECKPOINT_KEY, value: save,
    });

    async function assertWard() {
      await page.waitForFunction(() => window.__gameReady === true);
      await page.locator('#loading').waitFor({ state: 'hidden' });
      assert.equal(await page.locator('#threat-value').textContent(), '1 REMAINS');
      await page.keyboard.press('e');
      assert.match(await page.locator('#toast').textContent(), /bound to the living dead/i);
    }

    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await assertWard();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await assertWard();
  } finally {
    await browser?.close();
    await server.close();
  }
});
