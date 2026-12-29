import { strict as assert } from 'node:assert';
import test from 'node:test';
import { withBrowserPage } from './harness.mjs';

// `?stroll` builds the crypt a little in every frame, as players get it. Other
// tests hurry. This model belongs to the crypt, so holding it back keeps the
// crypt from being ready.
const LATE_MODEL = '**/chars/enemies/spider.glb*';
const position = (page) => page.evaluate(() => window.__cryptTest.whereabouts().position);

test('the village is open while the crypt is still being built', { timeout: 90_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route(LATE_MODEL, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`${origin}/?e2e&stroll`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__villageReady === true);
    await page.locator('#loading').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.__gameReady), undefined);

    // Heroes can be looked at and chosen, and there is somewhere to go.
    const start = await position(page);
    await page.keyboard.press('k');
    await page.locator('[data-hero="beastmaster"]').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => window.__cryptTest.snapshot().companions.length), 1, 'the wolf is there');
    await page.keyboard.down('s');
    await page.waitForFunction((z) => window.__cryptTest.whereabouts().position.z > z + 1.5, start.z);
    await page.keyboard.up('s');

    // Whoever is at the door too soon waits there, and then goes on.
    await page.evaluate(() => window.__cryptTest.talkToNpcByRole('Hunter'));
    await page.locator('#loading').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#loading-label').textContent(), 'Opening the crypt');
    assert.equal(await page.evaluate(() => window.__cryptTest.whereabouts().mode), 'town');
    release();
    await page.waitForFunction(() => window.__cryptTest.whereabouts().mode === 'dungeon');
    await page.locator('#loading').waitFor({ state: 'hidden' });
    const { enemies, hero, windowRuntimeErrors } = await page.evaluate(() => window.__cryptTest.snapshot());
    assert.ok(enemies.length > 50);
    assert.equal(hero.id, 'beastmaster');
    assert.deepEqual(windowRuntimeErrors, []);
  });
});

test('building the crypt never holds up the village for long', { timeout: 90_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    await page.goto(`${origin}/?e2e&stroll`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__gameReady === true);
    const steps = (await page.evaluate(() => window.__cryptTest.getBuildSteps())).sort((first, second) => second - first);
    // A computer that is busy with other tests can be late a few times.
    const fewest = Math.ceil(steps.length * 0.01);
    assert.ok(steps[fewest] < 20, `more than ${fewest} of ${steps.length} steps were long: ${steps.slice(0, fewest + 5).map(Math.round)} ms`);
  });
});

test('without the crypt the village stays open, and the door says what is wrong', { timeout: 90_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    await page.route(LATE_MODEL, (route) => route.abort());
    await page.goto(`${origin}/?e2e&stroll`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__villageReady === true);
    await page.locator('#loading').waitFor({ state: 'hidden' });
    const start = await position(page);
    await page.keyboard.down('s');
    await page.waitForFunction((z) => window.__cryptTest.whereabouts().position.z > z + 1.5, start.z);
    await page.keyboard.up('s');
    await page.evaluate(() => window.__cryptTest.talkToNpcByRole('Hunter'));
    await page.locator('#loading').waitFor({ state: 'visible' });
    await page.waitForFunction(() => /could not be loaded/.test(document.querySelector('#loading-label').textContent));
  });
});
