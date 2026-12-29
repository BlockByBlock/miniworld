import { strict as assert } from 'node:assert';

export const sampleMetrics = (page) => page.evaluate(() => new Promise((resolve) => {
  window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
    resolve(window.__cryptTest.renderMetrics());
  }));
}));

// Waits for the camera to arrive and everything in view to have been drawn.
export async function settledMetrics(page) {
  let latest = await sampleMetrics(page);
  for (let steady = 0, tries = 0; steady < 3; tries += 1) {
    assert.ok(tries < 60, 'the view never settled');
    await page.waitForTimeout(100);
    const next = await sampleMetrics(page);
    steady = next.geometries === latest.geometries ? steady + 1 : 0;
    latest = next;
  }
  return latest;
}
