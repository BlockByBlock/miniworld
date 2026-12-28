import { strict as assert } from 'node:assert';
import test from 'node:test';
import { createRunTracker } from '../../src/run-tracker.js';
import { CHECKPOINT_KEY, CHECKPOINT_VERSION } from '../../src/save-game.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';

const save = {
  version: CHECKPOINT_VERSION,
  roomId: 'wardenKeep',
  position: { x: 0, z: -46 },
  discoveredRooms: WORLD_DATA.rooms.map(({ id }) => id),
  playerHp: 100,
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
async function seedCheckpoint(page, origin, value) {
  await page.route(`${origin}/checkpoint-fixture`, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto(`${origin}/checkpoint-fixture`);
  await page.evaluate(([key, text]) => localStorage.setItem(key, text), [CHECKPOINT_KEY, JSON.stringify(value)]);
}

const savedRunStats = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).runStats, CHECKPOINT_KEY);

test('reload preserves the surviving Warden Thrall and keeps the spoils warded', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    await seedCheckpoint(page, origin, save);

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
    // This save has no run stats, like one from an earlier version. It resumes,
    // but the unknown history can never count as a best time.
    assert.equal((await savedRunStats(page)).complete, false);
  });
});

test('dying and retrying from a checkpoint keeps the time and stats of the whole delve', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const runStats = { ...createRunTracker().snapshot(1500), healsUsed: 4 };
    await seedCheckpoint(page, origin, { ...save, position: { x: 2.6, z: -43 }, playerHp: 1, runStats });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__gameReady === true);
    await page.locator('#loading').waitFor({ state: 'hidden' });
    await page.keyboard.press('d', { delay: 100 });
    await page.locator('#end-screen').waitFor({ state: 'visible' });
    assert.match(await page.locator('#run-summary').textContent(), /Delve Time25:/);

    const afterDeath = await savedRunStats(page);
    assert.ok(afterDeath.durationSeconds > 1500, `saved ${afterDeath.durationSeconds} s`);
    assert.ok(afterDeath.damageTaken > 0, 'the killing blow should be saved');

    await page.locator('#restart-button').click();
    await page.waitForFunction(() => window.__gameReady === true && document.querySelector('#end-screen').classList.contains('is-hidden'));
    const afterRetry = await savedRunStats(page);
    assert.ok(afterRetry.durationSeconds >= afterDeath.durationSeconds);
    assert.equal(afterRetry.healsUsed, 4);
    assert.equal(afterRetry.damageTaken, afterDeath.damageTaken);
    assert.equal(afterRetry.complete, true);
  });
});

test('learned skills survive a reload and a defeat, and the next run marks them', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const load = async () => {
      await page.waitForFunction(() => window.__gameReady === true);
      await page.locator('#loading').waitFor({ state: 'hidden' });
    };
    const learned = () => page.locator('.skill.is-learned').evaluateAll((skills) => skills.map(({ dataset }) => dataset.skill));
    // Every guardian is dead, so there are points for almost everything.
    await seedCheckpoint(page, origin, { ...save, position: { x: 2.6, z: -43 }, playerHp: 1, heroId: 'berserker', learned: ['blood_price'] });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await load();
    await page.keyboard.press('k');
    assert.deepEqual(await learned(), ['blood_price']);
    await page.locator('[data-skill="war_cry"]').click();
    await page.locator('[data-skill="finish_them"]').click();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await load();
    await page.keyboard.press('k');
    assert.deepEqual(await learned(), ['blood_price', 'war_cry', 'finish_them']);
    assert.equal(await page.locator('.skill-undo').count(), 0, 'a reload settles what was learned');
    await page.keyboard.press('Escape');

    await page.keyboard.press('d', { delay: 100 });
    await page.locator('#end-screen').waitFor({ state: 'visible' });
    await page.locator('#restart-button').click();
    await load();
    await page.keyboard.press('k');
    assert.deepEqual(await learned(), ['blood_price', 'war_cry', 'finish_them']);
    await page.keyboard.press('Escape');

    // A new game starts fresh and remembers what was learned.
    await page.keyboard.press('p');
    await page.locator('#pause-new-game-button').click();
    await load();
    await page.keyboard.press('k');
    assert.equal(await page.locator('[data-hero="berserker"]').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.locator('.skill .is-last').evaluateAll((marks) => marks.map((mark) => mark.closest('.skill').dataset.skill)), ['blood_price', 'war_cry', 'finish_them']);
  });
});
