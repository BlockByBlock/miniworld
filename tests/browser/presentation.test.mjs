import { strict as assert } from 'node:assert';
import { PERFORMANCE_BUDGET, evaluateFrameBudget } from '../../src/optimization-contracts.js';
import { JOURNEYS, journeyOf } from '../../src/game/world-rules.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { sampleMetrics, settledMetrics } from './metrics.mjs';
import test from './side-by-side.mjs';

const roomsOn = (journey) => WORLD_DATA.map.rooms.filter(({ id }) => journeyOf(WORLD_DATA.roomBranch, id) === journey);

// Every room, from its middle, where the most is in view. Everything was uploaded
// while loading, so none of them makes the player wait.
async function visitRooms(page, rooms) {
  const before = await sampleMetrics(page);
  for (const { id, minX, maxX, minZ, maxZ } of rooms) {
    await page.evaluate(([x, z]) => window.__cryptTest.placeAt(x, z), [(minX + maxX) / 2, (minZ + maxZ) / 2]);
    const metrics = await sampleMetrics(page);
    assert.equal(metrics.roomId, id);
    const verdict = evaluateFrameBudget({
      ...metrics,
      programGrowth: metrics.programs - before.programs,
      geometryGrowth: metrics.geometries - before.geometries,
    }, PERFORMANCE_BUDGET);
    assert.equal(verdict.ok, true, `${id} budget violations: ${verdict.violations.join('; ')}`);
  }
  return before;
}

// Samples the canvas in the same frame it was drawn, before it is cleared.
const countColors = (page) => page.evaluate(() => new Promise((resolve) => {
  window.requestAnimationFrame(() => {
    const copy = new OffscreenCanvas(64, 36).getContext('2d');
    copy.drawImage(document.querySelector('#scene'), 0, 0, 64, 36);
    const pixels = new Uint32Array(copy.getImageData(0, 0, 64, 36).data.buffer);
    resolve(new Set(pixels).size);
  });
}));

function collectProblems(page) {
  const problems = [];
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  page.on('pageerror', (error) => problems.push(error.message));
  return problems;
}

// Tests that draw: they catch shader errors, blank scenes, and
// 10-year-old PC render-budget regressions, which the other pages skip.
test('the village and the crypt both render within budget, with every message readable', { timeout: 180_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const problems = collectProblems(page);
    await page.goto(`${origin}/?e2e`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__gameReady === true);

    const village = await countColors(page);
    const townMetrics = await sampleMetrics(page);
    assert.ok(townMetrics, 'expected renderMetrics in town');
    const townVerdict = evaluateFrameBudget(townMetrics, PERFORMANCE_BUDGET);
    assert.equal(townVerdict.ok, true, `Town budget violations: ${townVerdict.violations.join('; ')}`);

    // The Beastmaster with every beast out is the most a hero can put on screen.
    await page.evaluate(() => window.__cryptTest.setHero('beastmaster'));
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    const crypt = await countColors(page);
    assert.ok(village > 100, `the village drew ${village} colors`);
    assert.ok(crypt > 100, `the crypt drew ${crypt} colors`);

    const { programs: baselinePrograms } = await visitRooms(page, roomsOn('crypt'));
    // A cleared room earns key 5.
    await page.evaluate(() => {
      window.__cryptTest.placeAt(-26, 9);
      window.__cryptTest.clearRoom();
      window.__cryptTest.placeAt(0, -55);
    });

    // Selecting the Crypt Warden draws all four hostile reticle geometries
    // (including its boss dashed ring), and the first Ward cast draws its
    // charge, shell, impact, and burst. Measure from before both so anything
    // startup failed to upload shows up here. Combat has not started, so the
    // Warden stands idle while the view settles.
    const beforeCast = await settledMetrics(page);
    assert.equal(await page.evaluate(() => window.__cryptTest.selectEnemyByName('Crypt Warden')), true);
    await page.keyboard.press('4');
    await page.waitForFunction(() => /ward active/i.test(document.querySelector('#toast').textContent));
    // Key 5 calls two wolves for the first time, so their bodies must already be uploaded.
    await page.waitForFunction(() => {
      if (window.__cryptTest.snapshot().companions.length === 3) return true;
      window.__cryptTest.useAction('signature');
      return false;
    }, null, { polling: 100 });
    await page.waitForTimeout(200);
    const afterResolve = await sampleMetrics(page);
    const combatVerdict = evaluateFrameBudget({
      ...afterResolve,
      programGrowth: afterResolve.programs - baselinePrograms,
      geometryGrowth: afterResolve.geometries - beforeCast.geometries,
    }, PERFORMANCE_BUDGET);
    assert.equal(combatVerdict.ok, true, `Combat cast budget violations: ${combatVerdict.violations.join('; ')}`);

    // Everything that can lie on the floor, none of which has been drawn yet.
    await page.evaluate((itemIds) => {
      for (const itemId of itemIds) window.__cryptTest.createLootAtPlayer(itemId);
    }, Object.keys(WORLD_DATA.items));
    const afterLoot = await sampleMetrics(page);
    const lootVerdict = evaluateFrameBudget({
      ...afterLoot,
      programGrowth: afterLoot.programs - baselinePrograms,
      geometryGrowth: afterLoot.geometries - beforeCast.geometries,
    }, PERFORMANCE_BUDGET);
    assert.equal(lootVerdict.ok, true, `Loot budget violations: ${lootVerdict.violations.join('; ')}`);

    // A graphics driver can restart at any time. The game waits, then goes on.
    await page.evaluate(() => {
      window.__lostContext = document.querySelector('#scene').getContext('webgl2').getExtension('WEBGL_lose_context');
      window.__lostContext.loseContext();
    });
    await page.locator('#render-status').waitFor({ state: 'visible' });
    await page.evaluate(() => window.__lostContext.restoreContext());
    await page.locator('#render-status').waitFor({ state: 'hidden' });
    const recovered = await countColors(page);
    assert.ok(recovered > 100, `after a restart the crypt drew ${recovered} colors`);
    assert.deepEqual(problems, []);

    // Other panels used to cover all four of these.
    const covered = await page.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      const message = document.querySelector('#toast');
      message.textContent = 'The guardians still hold this chamber.';
      message.classList.add('is-visible');
      document.querySelector('#target-status').innerHTML = '<span>Frozen</span>';
      document.querySelector('#dialogue-copy').textContent = 'Good hunting, Beastmaster. Keep the old dead from reaching Ravenrest.';
      for (const id of ['interaction', 'target-card', 'dialogue-card']) document.getElementById(id).classList.remove('is-hidden');
      const panels = ['#ability-strip', '#minimap-card', '#gear-card', '.help-card'];
      return ['#toast', '#interaction', '#target-card', '#dialogue-card'].filter((selector) => panels.some((panel) => {
        const [first, second] = [box(selector), box(panel)];
        return first.left < second.right && second.left < first.right
          && first.top < second.bottom && second.top < first.bottom;
      }));
    });
    assert.deepEqual(covered, [], 'another panel covers these');

    // The largest thing anyone says comes with a face and a chart, and a message may
    // arrive in the middle of it.
    for (const [width, height] of [[1280, 720], [1000, 640]]) {
      await page.setViewportSize({ width, height });
      const crossing = await page.evaluate(async () => {
        const show = (selector, src) => {
          const image = document.querySelector(selector);
          image.src = src;
          image.classList.remove('is-hidden');
          return image.decode();
        };
        const card = document.querySelector('#dialogue-card');
        card.classList.add('has-chart');
        card.classList.remove('is-hidden');
        await Promise.all([show('#dialogue-portrait', '/assets/npcs/wren.webp'), show('#dialogue-chart', '/assets/scenes/chart.webp')]);
        const first = card.getBoundingClientRect();
        return ['#toast', '.hud-top', '#ability-strip'].filter((selector) => {
          const second = document.querySelector(selector).getBoundingClientRect();
          return first.left < second.right && second.left < first.right && first.top < second.bottom && second.top < first.bottom;
        });
      });
      assert.deepEqual(crossing, [], `the chart keeps clear of these at ${width} by ${height}`);
    }
  }, { draw: true });
});

test('whoever comes home through the forest finds the way to a shore that renders within budget', { timeout: 120_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const problems = collectProblems(page);
    await page.goto(`${origin}/?e2e&scene=forestRoad&hero=beastmaster`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__gameReady === true);
    const forest = await sampleMetrics(page);
    const { exit } = JOURNEYS.crypt;
    await page.evaluate(([x, z]) => window.__cryptTest.placeAt(x, z), [exit.x, exit.z]);
    await page.waitForFunction(() => window.__cryptTest.whereabouts().mode === 'town');
    // The crypt is taken down, so nothing piles up from one journey to the next.
    const village = await sampleMetrics(page);
    assert.ok(village.geometries < forest.geometries / 2, `${village.geometries} shapes are left of ${forest.geometries}`);
    // Nobody can speak to anyone before the card of the way home is gone.
    await page.waitForFunction(() => document.querySelector('#loading').classList.contains('is-hidden'));
    await page.evaluate(() => ['Artificer', 'Town guard'].forEach((role) => window.__cryptTest.talkToNpcByRole(role)));
    await page.waitForFunction(() => window.__cryptTest.whereabouts().mode === 'dungeon');
    const shore = await countColors(page);
    assert.ok(shore > 100, `the shore drew ${shore} colors`);
    await visitRooms(page, roomsOn('shore'));
    assert.deepEqual(problems, []);
  }, { draw: true });
});

test('the road home from the shore leads into a village that renders within budget, down to its last moment', { timeout: 120_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const problems = collectProblems(page);
    await page.goto(`${origin}/?e2e&scene=shoreRoad&hero=beastmaster`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__gameReady === true);
    const { exit } = JOURNEYS.shore;
    await page.evaluate(([x, z]) => window.__cryptTest.placeAt(x, z), [exit.x, exit.z]);
    // There is no stop on the way.
    await page.waitForFunction(() => window.__cryptTest.whereabouts().roomId === 'ravenRoad');
    assert.equal(await page.evaluate(() => window.__cryptTest.whereabouts().mode), 'dungeon');
    const village = await countColors(page);
    assert.ok(village > 100, `the village drew ${village} colors`);
    const { programs, geometries } = await visitRooms(page, roomsOn('ravenrest'));

    // The crown goes back, and the crowd around the square lies down.
    await page.evaluate(() => {
      window.__cryptTest.clearRoom();
      window.__cryptTest.placeAt(-1.2, -433);
    });
    await page.waitForFunction(() => /put the crown back/i.test(document.querySelector('#interaction').textContent));
    await page.keyboard.press('e');
    await page.waitForTimeout(3000);
    const atRest = await sampleMetrics(page);
    const verdict = evaluateFrameBudget({ ...atRest, programGrowth: atRest.programs - programs, geometryGrowth: atRest.geometries - geometries }, PERFORMANCE_BUDGET);
    assert.equal(verdict.ok, true, `the last moment: ${verdict.violations.join('; ')}`);
    assert.deepEqual(problems, []);
  }, { draw: true });
});
