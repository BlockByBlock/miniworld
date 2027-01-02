import { strict as assert } from 'node:assert';
import { withBrowserPage } from './harness.mjs';
import test from './side-by-side.mjs';

// This model belongs to the crypt, so holding it back keeps the crypt from being ready.
const LATE_MODEL = '**/creatures/monsters/spider.glb*';
const position = (page) => page.evaluate(() => window.__cryptTest.whereabouts().position);
const ready = (page) => page.waitForFunction(() => window.__gameReady === true);
const card = (page) => page.locator('#loading');
const says = (page, words) => page.waitForFunction((label) => document.querySelector('#loading-label').textContent.includes(label), words);
// Whether the canvas is on show, where a half-drawn one would be black.
const isCanvasShown = (page) => page.evaluate(() => getComputedStyle(document.querySelector('canvas')).visibility === 'visible');

test('nobody can take a step before the crypt is built, and then nothing is left to build', { timeout: 90_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    const isAskedFor = page.waitForRequest(LATE_MODEL);
    await page.route(LATE_MODEL, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`${origin}/?e2e`, { waitUntil: 'domcontentloaded' });
    await isAskedFor;
    assert.equal(await card(page).isVisible(), true);
    assert.deepEqual([await page.evaluate(() => window.__gameReady), await isCanvasShown(page)], [undefined, false]);
    release();
    await ready(page);
    await card(page).waitFor({ state: 'hidden' });
    assert.equal(await isCanvasShown(page), true);
    const steps = await page.evaluate(() => window.__cryptTest.getBuildSteps().length);

    // Heroes can be looked at and chosen, and there is somewhere to go.
    const start = await position(page);
    await page.keyboard.press('k');
    await page.locator('[data-hero="beastmaster"]').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => window.__cryptTest.snapshot().companions.length), 1, 'the wolf is there');
    await page.keyboard.down('s');
    await page.waitForFunction((z) => window.__cryptTest.whereabouts().position.z > z + 1.5, start.z);
    await page.keyboard.up('s');
    await page.evaluate(() => window.__cryptTest.talkToNpcByRole('Hunter'));
    await page.waitForFunction(() => window.__cryptTest.whereabouts().mode === 'dungeon');
    assert.equal(await page.evaluate(() => window.__cryptTest.getBuildSteps().length), steps, 'all of it was built behind the card');
    const { enemies, hero, windowRuntimeErrors } = await page.evaluate(() => window.__cryptTest.snapshot());
    assert.ok(enemies.length > 50);
    assert.equal(hero.id, 'beastmaster');
    assert.deepEqual(windowRuntimeErrors, []);
  });
});

// `?pictures` keeps them up, as players get them. Other tests hurry.
test('a picture stays until it has been seen, or until somebody goes on', { timeout: 90_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    await page.goto(`${origin}/?e2e&pictures`, { waitUntil: 'domcontentloaded' });
    await ready(page);
    await card(page).waitFor({ state: 'hidden' });
    await page.evaluate(() => window.__cryptTest.talkToNpcByRole('Hunter'));
    await card(page).waitFor({ state: 'visible' });
    const since = Date.now();
    await page.waitForFunction(() => window.__cryptTest.whereabouts().mode === 'dungeon');
    assert.ok(Date.now() - since > 3000, 'the way was built long ago');
    await card(page).waitFor({ state: 'hidden' });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready(page);
    await card(page).waitFor({ state: 'hidden' });
    await page.evaluate(() => window.__cryptTest.talkToNpcByRole('Hunter'));
    // The card still says what it said the last time until it is up again.
    await card(page).waitFor({ state: 'visible' });
    await says(page, 'any key');
    const pressed = Date.now();
    await page.keyboard.press('w');
    await page.waitForFunction(() => window.__cryptTest.whereabouts().mode === 'dungeon');
    assert.ok(Date.now() - pressed < 3000, `it took ${Date.now() - pressed} ms`);
  });
});

test('without the crypt the card says what is wrong', { timeout: 90_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    await page.route(LATE_MODEL, (route) => route.abort());
    await page.goto(`${origin}/?e2e`, { waitUntil: 'domcontentloaded' });
    await says(page, 'could not be loaded');
    assert.equal(await card(page).isVisible(), true);
    assert.equal(await page.evaluate(() => window.__gameReady), undefined);
  });
});
