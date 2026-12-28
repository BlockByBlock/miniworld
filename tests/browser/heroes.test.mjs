import { strict as assert } from 'node:assert';
import test from 'node:test';
import { HERO_PREFS_KEY } from '../../src/hero-prefs.js';
import { CHECKPOINT_KEY, CHECKPOINT_VERSION } from '../../src/save-game.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

const { roster } = WORLD_DATA.heroes;

test('a hero is chosen in town, earns key 6, and picks a talent after the first seal', { timeout: 120_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e`);

    // Every hero loads, and the action bar follows the choice.
    for (const [heroId, hero] of Object.entries(roster)) {
      await game.chooseHero(heroId);
      const { playerMaxHp, companions } = await game.view();
      assert.equal(playerMaxHp, hero.maxHp);
      assert.equal(companions.length, heroId === 'beastmaster' ? 1 : 0, `${heroId} has the wrong beasts`);
      const label = await page.locator('[data-ability="attack"] small').textContent();
      assert.equal(label, hero.abilities.attack.short ?? hero.abilities.attack.name);
    }

    // The Mage's fire or frost choice changes key 6.
    await game.chooseHero('mage', { path: 'glacialNova' });
    assert.match(await page.locator('[data-ability="signature"]').getAttribute('aria-label'), /Glacial Nova/);
    await game.chooseHero('knight');
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await game.frames(4);

    // The hero is locked during a run, and key 6 has to be earned.
    await page.keyboard.press('k');
    assert.equal(await page.locator('[data-hero]').count(), 0);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => window.__cryptTest.setHero('mage').ok), false);
    await page.keyboard.press('6');
    await game.frames(2);
    assert.match((await game.view()).toast, /clear a room to earn whirlwind cleave/i);
    await page.evaluate(() => {
      window.__cryptTest.openGateById('entry-corridor');
      window.__cryptTest.placeAt(0, 12);
      window.__cryptTest.openGateById('west-corridor');
      window.__cryptTest.placeAt(-26, 9);
      window.__cryptTest.clearRoom();
    });
    await game.frames(2);
    assert.match((await game.view()).toast, /you earned whirlwind cleave/i);
    assert.ok((await game.view()).ready.includes('signature'));

    await page.evaluate(() => {
      window.__cryptTest.openGateById('west-deep-corridor');
      window.__cryptTest.placeAt(-47, 9);
      window.__cryptTest.clearRoom();
      window.__cryptTest.openGateById('west-drop');
      window.__cryptTest.placeAt(-47, -13);
      window.__cryptTest.clearRoom();
    });
    await game.pressUntil('e', ({ hero }) => hero.screenOpen, 'open the talent screen');
    assert.equal(await page.locator('[data-talent]').count(), 3);

    // Deciding later keeps the offer open and marks the hero button.
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#hero-badge').isVisible(), true);
    await page.keyboard.press('k');
    await game.pickTalent('crushing_blow');
    const { hero } = await game.view();
    assert.deepEqual([hero.screenOpen, hero.talentOffered], [false, false]);
    assert.equal(await page.locator('#hero-badge').isVisible(), false);
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('a fallen beast stays down until it is called or the room is clear', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e`);
    await game.chooseHero('beastmaster');
    await page.evaluate(() => {
      window.__cryptTest.enterDungeon();
      window.__cryptTest.openGateById('entry-corridor');
      window.__cryptTest.placeAt(0, 12);
    });
    await game.frames(4);
    // The gate closed behind the hero, and the wolf came through.
    const { companions: [wolf], roomId } = await game.view();
    assert.equal(roomId, 'hub');
    assert.ok(Math.hypot(wolf.x, wolf.z - 12) < 3, `the wolf is at (${wolf.x}, ${wolf.z})`);

    // Four guardians against a wolf whose hero only watches.
    await page.evaluate(() => {
      window.__cryptTest.openGateById('west-corridor');
      window.__cryptTest.placeAt(-26, 9);
    });
    await page.keyboard.press('w', { delay: 60 });
    for (let step = 0; step < 130 && !(await game.view()).companions[0].down; step += 1) await game.frames(4);
    const fallen = await game.view();
    assert.equal(fallen.companions[0].down, true, 'the wolf never fell');
    assert.equal(fallen.failed, false);
    await page.evaluate(() => window.__cryptTest.clearRoom());
    await game.frames(4);
    assert.equal((await game.view()).companions[0].down, false);
  });
});

test('the last hero is remembered, and a run saved with an Oath resumes as the matching hero', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const chosen = () => page.locator('#hero-button-label').textContent();
    const load = async () => {
      await page.waitForFunction(() => window.__gameReady === true);
      await page.locator('#loading').waitFor({ state: 'hidden' });
    };
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await load();
    assert.equal(await chosen(), 'Knight');
    await page.keyboard.press('k');
    await page.locator('[data-hero="berserker"]').click();
    await page.locator('.hero-close').click();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await load();
    assert.equal(await chosen(), 'Berserker');

    const save = {
      version: CHECKPOINT_VERSION,
      roomId: 'hub',
      position: { x: 0, z: 12 },
      discoveredRooms: ['entrance', 'hub'],
      playerHp: 130,
      inventory: Array(6).fill(null),
      equippedSlot: null,
      seals: { west: false, east: false },
      archiveKey: false,
      openedChests: [],
      deadEnemies: [],
      loot: [],
      gates: [],
      skillAllocation: { classId: 'knight', oath: 'rimeguard', ranks: { rime_chill: 2 }, choices: {} },
    };
    // Leaving the page saves the run in progress, so write the old save afterwards.
    await page.route(`${origin}/fixture`, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
    await page.goto(`${origin}/fixture`);
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [CHECKPOINT_KEY, JSON.stringify(save)]);
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await load();
    assert.equal(await chosen(), 'Mage');
    assert.match(await page.locator('[data-ability="signature"]').getAttribute('aria-label'), /Glacial Nova.*earn/);
    assert.equal(await page.locator('#health-value').textContent(), '100 / 100');
    // Resuming an old run is not a new choice.
    const prefs = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), HERO_PREFS_KEY);
    assert.equal(prefs.heroId, 'berserker');
  });
});
