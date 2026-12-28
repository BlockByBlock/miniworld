import { strict as assert } from 'node:assert';
import test from 'node:test';
import { HERO_PREFS_KEY } from '../../src/hero-prefs.js';
import { CHECKPOINT_KEY, CHECKPOINT_VERSION } from '../../src/save-game.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

const { roster } = WORLD_DATA.heroes;

test('a hero is chosen in town, earns key 6, and spends skill points', { timeout: 120_000 }, async () => {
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
    // The news of a new level waits until this has been read.
    assert.match((await game.view()).toast, /you earned whirlwind cleave/i);
    await game.frames(100);
    assert.match((await game.view()).toast, /level 3\. you have 2 skill points/i);
    assert.ok((await game.view()).ready.includes('signature'));

    // Four kills make two levels, and the hero button counts the points.
    const { level, pointsLeft } = (await game.view()).hero;
    assert.deepEqual([level, pointsLeft], [3, 2]);
    assert.equal(await page.locator('#hero-badge').textContent(), '2');
    assert.equal(await page.locator('#level-value').textContent(), 'LEVEL 3');

    const learned = async () => (await game.view()).hero.learned;
    const points = page.locator('.hero-points');
    await page.keyboard.press('3');
    await game.frames(2);
    assert.match((await game.view()).toast, /nothing on key 3 yet/i);
    await page.keyboard.press('k');
    // A skill needs the one before it, and says so.
    await page.locator('[data-skill="blade_rush"]').click({ force: true });
    assert.equal(await points.textContent(), 'Learn Cleaving Edge first.');
    assert.deepEqual(await learned(), []);
    await page.locator('[data-skill="cleaving_edge"]').click();
    await page.locator('[data-skill="blade_rush"]').click();
    await page.locator('[data-skill="iron_skin"]').click({ force: true });
    assert.equal(await points.textContent(), 'Iron Skin costs 1 point.');
    assert.deepEqual(await learned(), ['cleaving_edge', 'blade_rush']);
    // Taking back the first one takes the one that needs it along.
    await page.locator('[data-skill="cleaving_edge"]').click();
    assert.deepEqual(await learned(), []);
    await page.locator('[data-skill="cleaving_edge"]').click();
    await page.locator('[data-skill="blade_rush"]').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#hero-badge').isVisible(), false);
    // The new ability is on the bar, and what is settled stays.
    assert.ok((await game.view()).ready.includes('key3'));
    await page.keyboard.press('k');
    await page.locator('[data-skill="blade_rush"]').click({ force: true });
    assert.deepEqual(await learned(), ['cleaving_edge', 'blade_rush']);
    await page.keyboard.press('Escape');

    // Blade Rush carries the Knight past the enemy it is aimed at.
    await page.evaluate(() => {
      window.__cryptTest.openGateById('west-deep-corridor');
      window.__cryptTest.placeAt(-44, 9);
    });
    await game.frames(2);
    const { position: from, enemies: before } = await game.view();
    await game.pressUntil('3', ({ ready }) => !ready.includes('key3'), 'rush');
    await game.frames(14);
    const { position: to, enemies: after } = await game.view();
    assert.ok(Math.hypot(to.x - from.x, to.z - from.z) > 3, 'the Knight did not rush');
    assert.ok(after.some(({ hp }, index) => hp < before[index].hp), 'the rush hit nobody');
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

    // Call the Pack brings a fallen wolf back at once, and the bull with it.
    await page.evaluate(() => {
      window.__cryptTest.openGateById('west-deep-corridor');
      window.__cryptTest.placeAt(-47, 9);
    });
    await page.keyboard.press('w', { delay: 60 });
    for (let step = 0; step < 40 && !(await game.view()).companions[0].down; step += 1) {
      await page.keyboard.press('4');
      await game.frames(20);
    }
    assert.equal((await game.view()).companions[0].down, true, 'the wolf never fell again');
    await game.pressUntil('6', ({ companions }) => companions.length > 1, 'call the pack');
    const called = (await game.view()).companions.map(({ kind, down }) => [kind, down]);
    assert.deepEqual(called.slice(0, 2), [['wolf', false], ['bull', false]]);
  });
});

test('Heroic Crypt is switched on in town, toughens every guardian, and stays locked inside', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e`);
    const standard = (await game.view()).enemies;
    await page.keyboard.press('k');
    await page.locator('.hero-difficulty').click();
    assert.equal(await page.locator('.hero-difficulty').getAttribute('aria-pressed'), 'true');
    // The message has to be readable in front of the hero screen.
    const front = await page.evaluate(() => {
      const [toast, screen] = ['#toast', '#hero-screen'].map((id) => getComputedStyle(document.querySelector(id)).zIndex);
      return Number(toast) > Number(screen);
    });
    assert.equal(front, true);
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await game.frames(4);

    const { difficulty, enemies } = await game.view();
    assert.equal(difficulty, 'heroic');
    const { enemyHpMult } = WORLD_DATA.difficulties.heroic;
    enemies.forEach(({ id, maxHp }, index) => {
      assert.equal(maxHp, Math.round(standard[index].maxHp * enemyHpMult), `${id} is not tougher`);
    });
    assert.match(await page.locator('#player-status').textContent(), /HEROIC/);
    assert.equal(await page.evaluate(() => window.__cryptTest.setDifficulty('standard').ok), false);
    assert.equal((await game.view()).difficulty, 'heroic');
  });
});

test('Firestarter lets the Mage keep walking through a whole cast', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e`);
    await game.chooseHero('mage');
    await page.evaluate(() => {
      window.__cryptTest.enterDungeon();
      for (const [corridor, x, z] of [['entry-corridor', 0, 12], ['west-corridor', -26, 9], ['west-corridor', 0, 12], ['east-corridor', 26, 9]]) {
        window.__cryptTest.openGateById(corridor);
        window.__cryptTest.placeAt(x, z);
        if (x < 0) window.__cryptTest.clearRoom();
      }
      window.__cryptTest.learnSkill('firestarter');
    });
    await game.frames(2);
    await page.evaluate(() => window.__cryptTest.selectEnemyByName('Sunken Watch'));

    // From pressing 1 until the Mage can act again, the spell goes off halfway.
    const { position: from, enemies: before } = await game.view();
    await page.keyboard.down('s');
    await page.keyboard.press('1');
    await game.frames(12);
    await page.keyboard.up('s');
    const { position: to } = await game.view();
    const walked = Math.hypot(to.x - from.x, to.z - from.z);
    await game.frames(10);
    const hp = (enemies) => enemies.find(({ id }) => id === 'Sunken Watch').hp;
    assert.ok(hp((await game.view()).enemies) < hp(before), 'the spell never landed');
    const steps = 0.6 * WORLD_DATA.player.speed;
    assert.ok(walked > steps * 0.85, `the Mage walked ${walked.toFixed(2)} m instead of ${steps.toFixed(2)} m`);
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
