import { strict as assert } from 'node:assert';
import test from 'node:test';
import { withBrowserPage } from './harness.mjs';

// The only test that draws: it catches shader errors and blank scenes, which
// the other pages skip along with their draw calls.
test('the village and the crypt both render, with every message readable', { timeout: 120_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const problems = [];
    page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
    page.on('pageerror', (error) => problems.push(error.message));
    await page.goto(`${origin}/?e2e`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__gameReady === true);

    // Samples the canvas in the same frame it was drawn, before it is cleared.
    const countColors = () => page.evaluate(() => new Promise((resolve) => {
      window.requestAnimationFrame(() => {
        const copy = new OffscreenCanvas(64, 36).getContext('2d');
        copy.drawImage(document.querySelector('#scene'), 0, 0, 64, 36);
        const pixels = new Uint32Array(copy.getImageData(0, 0, 64, 36).data.buffer);
        resolve(new Set(pixels).size);
      });
    }));
    const village = await countColors();
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    const crypt = await countColors();
    assert.ok(village > 100, `the village drew ${village} colors`);
    assert.ok(crypt > 100, `the crypt drew ${crypt} colors`);
    assert.deepEqual(problems, []);

    // Other panels used to cover all four of these.
    const covered = await page.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      const message = document.querySelector('#toast');
      message.textContent = 'The guardians still hold this chamber.';
      message.classList.add('is-visible');
      document.querySelector('#target-status').innerHTML = '<span>Frozen</span>';
      document.querySelector('#dialogue-copy').textContent = 'The cryptwalker has arrived. Keep the old dead from reaching Ravenrest.';
      for (const id of ['interaction', 'target-card', 'dialogue-card']) document.getElementById(id).classList.remove('is-hidden');
      const panels = ['#ability-strip', '#minimap-card', '#backpack-card', '.help-card'];
      return ['#toast', '#interaction', '#target-card', '#dialogue-card'].filter((selector) => panels.some((panel) => {
        const [first, second] = [box(selector), box(panel)];
        return first.left < second.right && second.left < first.right
          && first.top < second.bottom && second.top < first.bottom;
      }));
    });
    assert.deepEqual(covered, [], 'another panel covers these');
  }, { draw: true });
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
