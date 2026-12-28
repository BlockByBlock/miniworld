import { strict as assert } from 'node:assert';
import test, { describe } from 'node:test';
import { PERFORMANCE_BUDGET, evaluateFrameBudget } from '../../src/optimization-contracts.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';

const sampleMetrics = (page) => page.evaluate(() => new Promise((resolve) => {
  window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
    resolve(window.__cryptTest.renderMetrics());
  }));
}));

// Waits for the camera to arrive and everything in view to have been drawn.
async function settledMetrics(page) {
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

// The only tests that draw: they catch shader errors, blank scenes, and
// 10-year-old PC render-budget regressions, which the other pages skip.
test('the village and the crypt both render within budget, with every message readable', { timeout: 120_000 }, async () => {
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
    const townMetrics = await sampleMetrics(page);
    assert.ok(townMetrics, 'expected renderMetrics in town');
    const townVerdict = evaluateFrameBudget(townMetrics, PERFORMANCE_BUDGET);
    assert.equal(townVerdict.ok, true, `Town budget violations: ${townVerdict.violations.join('; ')}`);

    // The Beastmaster with every beast out is the most a hero can put on screen.
    await page.evaluate(() => window.__cryptTest.setHero('beastmaster'));
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    const crypt = await countColors();
    assert.ok(village > 100, `the village drew ${village} colors`);
    assert.ok(crypt > 100, `the crypt drew ${crypt} colors`);

    const baselinePrograms = (await sampleMetrics(page)).programs;
    const roomCheckpoints = [
      ['entrance', () => {}],
      ['hub', () => {
        window.__cryptTest.openGateById('entry-corridor');
        window.__cryptTest.placeAt(0, 12);
      }],
      ['westGate', () => {
        window.__cryptTest.openGateById('west-corridor');
        window.__cryptTest.placeAt(-26, 9);
      }],
      ['wardenKeep', () => {
        window.__cryptTest.clearRoom();
        window.__cryptTest.placeAt(0, -42);
      }],
    ];
    for (const [label, move] of roomCheckpoints) {
      await page.evaluate(move);
      const metrics = await sampleMetrics(page);
      const verdict = evaluateFrameBudget({
        ...metrics,
        programGrowth: metrics.programs - baselinePrograms,
      }, PERFORMANCE_BUDGET);
      assert.equal(verdict.ok, true, `${label} budget violations: ${verdict.violations.join('; ')}`);
    }

    // Selecting the Crypt Warden draws all four hostile reticle geometries
    // (including its boss dashed ring), and the first Ward cast draws its
    // charge, shell, impact, and burst. Measure from before both so anything
    // startup failed to upload shows up here. Combat has not started, so the
    // Warden stands idle while the view settles.
    const beforeCast = await settledMetrics(page);
    assert.equal(await page.evaluate(() => window.__cryptTest.selectEnemyByName('Crypt Warden')), true);
    await page.keyboard.press('5');
    await page.waitForFunction(() => /ward active/i.test(document.querySelector('#toast').textContent));
    // Key 6 brings the bull out for the first time, so its model must already be uploaded.
    await page.waitForFunction(() => {
      if (window.__cryptTest.snapshot().companions.length === 2) return true;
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

    // Everything a guardian can drop, none of which has been drawn yet.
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
    const recovered = await countColors();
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

// The first two skills of every branch, which puts every new ability on the bar.
const NEW_SLOTS = ['key3', 'key7', 'key8'];

describe('new skills', { concurrency: 2 }, () => {
  for (const [heroId, hero] of Object.entries(WORLD_DATA.heroes.roster)) {
    test(`the skills a ${hero.name} learns draw nothing that startup did not prepare`, { timeout: 60_000 }, async () => {
      await withBrowserPage(async ({ page, origin }) => {
        const problems = [];
        page.on('pageerror', (error) => problems.push(error.message));
        await page.goto(`${origin}/?e2e`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.__gameReady === true);
        const learned = await page.evaluate(([id, skills]) => {
          window.__cryptTest.setHero(id);
          window.__cryptTest.enterDungeon();
          for (const [corridor, x, z] of [
            ['entry-corridor', 0, 12], ['west-corridor', -26, 9], ['west-deep-corridor', -47, 9], ['west-drop', -47, -13],
            ['west-drop', -47, 9], ['west-deep-corridor', -26, 9], ['west-corridor', 0, 12],
            ['east-corridor', 26, 9], ['east-deep-corridor', 47, 9],
          ]) {
            window.__cryptTest.openGateById(corridor);
            window.__cryptTest.placeAt(x, z);
            window.__cryptTest.clearRoom();
          }
          window.__cryptTest.openGateById('east-drop');
          window.__cryptTest.placeAt(47, -9);
          return skills.map((skillId) => window.__cryptTest.learnSkill(skillId).ok);
        }, [heroId, hero.tree.flatMap(({ skills }) => skills.slice(0, 2).map(({ id }) => id))]);
        assert.deepEqual(learned, Array(6).fill(true));
        const before = await settledMetrics(page);
        for (const slot of NEW_SLOTS) {
          await page.waitForFunction((name) => {
            window.__cryptTest.useAction(name);
            return document.querySelector(`[data-ability="${name}"]`).classList.contains('is-cooling');
          }, slot, { polling: 60 });
          await page.waitForTimeout(500);
          const after = await sampleMetrics(page);
          const verdict = evaluateFrameBudget({
            ...after,
            programGrowth: after.programs - before.programs,
            geometryGrowth: after.geometries - before.geometries,
          }, PERFORMANCE_BUDGET);
          assert.equal(verdict.ok, true, `${slot} budget violations: ${verdict.violations.join('; ')}`);
        }
        assert.deepEqual(problems, []);
      }, { draw: true });
    });
  }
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
