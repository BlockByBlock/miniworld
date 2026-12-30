import { strict as assert } from 'node:assert';
import test from 'node:test';
import { planRun } from '../../src/game/crypt-plan.js';
import { emptyGear } from '../../src/game/gear.js';
import { sceneSave } from '../../src/game/scenes.js';
import { createRunTracker } from '../../src/run-tracker.js';
import { CHECKPOINT_KEY, CHECKPOINT_VERSION } from '../../src/save-game.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';

const save = {
  version: CHECKPOINT_VERSION,
  seed: 1,
  difficulty: 'standard',
  roomId: 'wardenKeep',
  position: { x: -5, z: -65.8 },
  discoveredRooms: WORLD_DATA.rooms.map(({ id }) => id),
  playerHp: 100,
  gear: emptyGear(),
  drafts: 0,
  seals: { west: true, east: true },
  archiveKey: true,
  openedChests: ['west-seal', 'east-seal', 'archive-key'],
  // Only the Warden and two guards are left on the way.
  deadEnemies: planRun(WORLD_DATA, 1).filter(({ roomId, calledBy }) => roomId !== 'wardenKeep' && !calledBy).map(({ id }) => id),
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

test('reload brings back whoever was still standing and keeps the spoils sealed', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    await seedCheckpoint(page, origin, save);

    async function assertWard() {
      await page.waitForFunction(() => window.__gameReady === true);
      await page.locator('#loading').waitFor({ state: 'hidden' });
      assert.equal(await page.locator('#threat-value').textContent(), '3 HERE');
      await page.keyboard.press('e');
      assert.match(await page.locator('#toast').textContent(), /bound to the living dead/i);
    }

    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await assertWard();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await assertWard();
    // This save has no run stats. It resumes, but the unknown history can never
    // count as a best time.
    assert.equal((await savedRunStats(page)).complete, false);
  });
});

test('dying and retrying from a checkpoint keeps the time and stats of the whole delve', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const runStats = { ...createRunTracker().snapshot(1500), healsUsed: 4 };
    await seedCheckpoint(page, origin, { ...save, position: { x: -5, z: -60 }, playerHp: 1, runStats });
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
    // A saved run opens once its crypt is built, and the village without it.
    const load = async () => {
      await page.waitForFunction(() => window.__villageReady === true);
      await page.locator('#loading').waitFor({ state: 'hidden' });
    };
    const learned = () => page.locator('.skill-tile.is-learned').evaluateAll((tiles) => tiles.map(({ dataset }) => dataset.tile));
    // Almost everyone is dead, so there are points for almost everything.
    await seedCheckpoint(page, origin, { ...save, position: { x: -5, z: -60 }, playerHp: 1, heroId: 'berserker', learned: ['fed'] });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await load();
    await page.keyboard.press('k');
    assert.deepEqual(await learned(), ['fed']);
    for (const id of ['thick_blood', 'iron_arm']) {
      await page.locator(`[data-tile="${id}"]`).click();
      await page.locator(`[data-learn="${id}"]`).click();
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await load();
    await page.keyboard.press('k');
    assert.deepEqual(await learned(), ['fed', 'thick_blood', 'iron_arm']);
    assert.equal(await page.locator('.skill-undo').count(), 0, 'a reload settles what was learned');
    await page.keyboard.press('Escape');

    await page.keyboard.press('d', { delay: 100 });
    await page.locator('#end-screen').waitFor({ state: 'visible' });
    await page.locator('#restart-button').click();
    await load();
    await page.keyboard.press('k');
    assert.deepEqual(await learned(), ['fed', 'thick_blood', 'iron_arm']);
    await page.keyboard.press('Escape');

    // A new game starts fresh and remembers what was learned.
    await page.keyboard.press('p');
    await page.locator('#pause-new-game-button').click();
    await load();
    await page.keyboard.press('k');
    assert.equal(await page.locator('[data-hero="berserker"]').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.locator('.skill-tile .is-last').evaluateAll((marks) => marks.map((mark) => mark.closest('.skill-tile').dataset.tile)), ['fed', 'thick_blood', 'iron_arm']);
    assert.equal(await page.locator('.skill-tile .is-filled').count(), 0, 'something was learned before the run began');
  });
});

test('a resumed run finds the same crypt and the open stairs', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const { deadEnemies } = save;
    const keep = planRun(WORLD_DATA, 1).filter(({ roomId, calledBy }) => roomId === 'wardenKeep' && !calledBy).map(({ id }) => id);
    await seedCheckpoint(page, origin, {
      ...save, position: { x: 0, z: -65.6 }, deadEnemies: [...deadEnemies, ...keep], openedChests: [...save.openedChests, 'warden-spoils'],
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__gameReady === true);
    await page.locator('#loading').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#objective').textContent(), 'Climb out of the crypt');
    await page.waitForFunction(() => /take the stairs up to the forest/i.test(document.querySelector('#interaction').textContent));
    await page.keyboard.press('e');
    await page.waitForFunction(() => document.querySelector('#area-name').textContent === 'The Gloamwood');
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), CHECKPOINT_KEY);
    assert.deepEqual([stored.roomId, stored.seed], ['forestEdge', 1]);
  });
});

test('wherever a road leads, a reload finds the story where it was', { timeout: 90_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const objective = () => page.locator('#objective').textContent();
    const load = async () => {
      await page.waitForFunction(() => window.__villageReady === true);
      await page.locator('#loading').waitFor({ state: 'hidden' });
    };
    const stored = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), CHECKPOINT_KEY);
    const square = sceneSave('ravenSquare');
    const everyone = planRun(WORLD_DATA, square.seed).filter(({ calledBy }) => !calledBy).map(({ id }) => id);
    const visits = [
      // A few steps before the end of each road. The key leads slantwise over the map.
      { save: sceneSave('forestRoad'), position: { x: -5.5, z: -173.2 }, first: 'Go home', chapter: 'shore', inTown: true, next: 'Show Vale what you took' },
      // Nobody can rest in the village yet.
      { save: sceneSave('shoreRoad'), position: { x: -63.5, z: -297.2 }, first: 'Go home', chapter: 'ravenrest', inTown: false, next: 'Get into the village' },
      // Whoever left while the dead were lying down has seen the end of them.
      { save: { ...square, deadEnemies: everyone, openedChests: [...square.openedChests, 'crown-rest'] }, position: { x: 0, z: -430 }, chapter: 'home', inTown: true, next: 'Talk to Wren' },
    ];
    for (const { save: seed, position, first, chapter, inTown, next } of visits) {
      await seedCheckpoint(page, origin, { ...seed, position });
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await load();
      if (first) assert.equal(await objective(), first);
      await page.keyboard.down('a');
      await page.waitForFunction((title) => document.querySelector('#objective').textContent === title, next, { timeout: 15_000 });
      await page.keyboard.up('a');
      const { deadEnemies, openedChests, ...home } = await stored();
      assert.deepEqual([home.chapter, home.inTown, home.chartRead], [chapter, inTown, chapter !== 'shore']);
      assert.ok(openedChests.includes('warden-spoils'), 'what the crypt gave stays given');

      await page.reload({ waitUntil: 'domcontentloaded' });
      await load();
      assert.equal(await objective(), next);
      const again = await stored();
      assert.deepEqual([again.deadEnemies, again.openedChests], [deadEnemies, openedChests]);
    }
  });
});
