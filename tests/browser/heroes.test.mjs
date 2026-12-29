import { strict as assert } from 'node:assert';
import test from 'node:test';
import { HERO_PREFS_KEY } from '../../src/hero-prefs.js';
import { CHECKPOINT_KEY, CHECKPOINT_VERSION } from '../../src/save-game.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';

const { roster } = WORLD_DATA.heroes;

test('a hero is chosen in town, earns key 5, and spends skill points', { timeout: 120_000 }, async () => {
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

    // The Mage's fire or frost choice changes key 5.
    await game.chooseHero('mage', { path: 'glacialNova' });
    assert.match(await page.locator('[data-ability="signature"]').getAttribute('aria-label'), /Glacial Nova/);
    await game.chooseHero('knight');
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await game.frames(4);

    // The hero is locked during a run, and key 5 has to be earned.
    await page.keyboard.press('k');
    assert.equal(await page.locator('[data-hero]').count(), 0);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => window.__cryptTest.setHero('mage').ok), false);
    await page.keyboard.press('5');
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
    assert.match((await game.view()).toast, /level 3\. you have 4 skill points/i);
    assert.ok((await game.view()).ready.includes('signature'));

    // A cleared room makes two levels of two points, and the hero button counts them.
    const { level, pointsLeft } = (await game.view()).hero;
    assert.deepEqual([level, pointsLeft], [3, 4]);
    assert.equal(await page.locator('#hero-badge').textContent(), '4');
    assert.equal(await page.locator('#level-value').textContent(), 'LEVEL 3');

    const learned = async () => (await game.view()).hero.learned;
    const points = page.locator('.hero-points');
    await page.keyboard.press('6');
    await game.frames(2);
    assert.match((await game.view()).toast, /nothing on key 6 yet/i);
    await page.keyboard.press('k');
    // A skill needs the one before it, and says so.
    await page.locator('[data-skill="blade_rush"]').click({ force: true });
    assert.equal(await points.textContent(), 'Learn Cleaving Edge first.');
    assert.deepEqual(await learned(), []);
    await page.locator('[data-skill="cleaving_edge"]').click();
    const next = page.locator('[data-skill="cleaving_edge"] .skill-next');
    assert.equal((await next.textContent()).trim(), 'Level 2 Sword also hits three nearby enemies for 85% damage.');
    assert.deepEqual(await next.locator('b').allTextContents(), ['three', '85%'], 'what changes stands out');
    await page.locator('[data-skill="blade_rush"]').click();
    // The last one of a branch wants the others at their highest level.
    await page.locator('[data-skill="endless_whirlwind"]').click({ force: true });
    assert.equal(await points.textContent(), 'Learn Crushing Blow first.');
    // It says so where the branches are stacked and the reader scrolled down, too.
    const wide = page.viewportSize();
    await page.setViewportSize({ width: 760, height: 700 });
    await page.locator('[data-skill="hammer_of_dawn"]').click({ force: true });
    assert.equal(await points.textContent(), 'Learn Quick Bash first.');
    assert.ok((await points.boundingBox()).y > 0, 'scrolled out of view');
    await page.setViewportSize(wide);
    // A second click on the same skill raises it, and one below shows by how much.
    await page.locator('[data-skill="blade_rush"]').click();
    await page.locator('[data-skill="blade_rush"]').click();
    assert.equal(await page.locator('[data-skill="blade_rush"] .is-filled').count(), 3);
    await page.locator('[data-skill="blade_rush"]').click({ force: true });
    assert.equal(await points.textContent(), 'Blade Rush is at its highest level.');
    await page.locator('[data-skill="iron_skin"]').click({ force: true });
    assert.equal(await points.textContent(), 'Iron Skin costs 1 point.');
    assert.deepEqual(await learned(), ['cleaving_edge', 'blade_rush', 'blade_rush', 'blade_rush']);
    // Points come back one at a time, and the first skill takes the ones that need it along.
    await page.locator('[data-undo="blade_rush"]').click();
    assert.deepEqual(await learned(), ['cleaving_edge', 'blade_rush', 'blade_rush']);
    await page.locator('[data-undo="cleaving_edge"]').click();
    assert.deepEqual(await learned(), []);
    await page.locator('[data-skill="cleaving_edge"]').click();
    await page.locator('[data-skill="blade_rush"]').click();
    await page.locator('[data-skill="blade_rush"]').click();
    await page.locator('[data-skill="iron_skin"]').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#hero-badge').isVisible(), false);
    // The new ability is on the bar, and what is settled stays.
    assert.ok((await game.view()).ready.includes('skill1'));
    assert.equal(await page.locator('[data-ability="skill1"]').getAttribute('data-level'), '2');
    assert.match(await page.locator('[data-ability="skill1"]').getAttribute('title'), /50 damage/);
    await page.keyboard.press('k');
    assert.equal(await page.locator('.skill-undo').count(), 0);
    await page.keyboard.press('Escape');

    // Blade Rush carries the Knight past the enemy it is aimed at.
    await page.evaluate(() => {
      window.__cryptTest.openGateById('west-deep-corridor');
      window.__cryptTest.placeAt(-44, 9);
    });
    await game.frames(2);
    const { position: from, enemies: before } = await game.view();
    await game.pressUntil('6', ({ ready }) => !ready.includes('skill1'), 'rush');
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

    const strikeDown = async (x, z) => {
      await page.evaluate((spot) => {
        window.__cryptTest.placeAt(...spot);
        window.__cryptTest.damageBeasts(900);
      }, [x, z]);
      await game.frames(4);
    };
    await strikeDown(-26, 9);
    const fallen = await game.view();
    assert.equal(fallen.companions[0].down, true, 'the wolf never fell');
    assert.equal(fallen.failed, false);
    await page.evaluate(() => window.__cryptTest.clearRoom());
    await game.frames(4);
    assert.equal((await game.view()).companions[0].down, false);

    // Call the Pack brings a fallen wolf back at once, and the bull with it.
    await strikeDown(-47, 9);
    // Nobody comes back by themselves while the room is held.
    await game.frames(40);
    assert.equal((await game.view()).companions[0].down, true, 'the wolf never fell again');
    await game.pressUntil('5', ({ companions }) => companions.length > 1, 'call the pack');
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
      for (const [corridor, x, z] of [['entry-corridor', 0, 12], ['west-corridor', -26, 9], ['west-corridor', 0, 12], ['east-corridor', 20.6, 8]]) {
        window.__cryptTest.openGateById(corridor);
        window.__cryptTest.placeAt(x, z);
        if (x < 0) window.__cryptTest.clearRoom();
      }
      window.__cryptTest.learnSkill('firestarter');
    });
    await game.frames(2);
    const [{ id: targetId }] = (await game.view()).enemies.filter(({ roomId, dormant }) => roomId === 'eastGate' && !dormant)
      .sort((first, second) => first.x - second.x);
    await page.evaluate((id) => window.__cryptTest.selectEnemyById(id), targetId);

    // From pressing 1 until the Mage can act again, the spell goes off halfway.
    const { position: from, enemies: before } = await game.view();
    await page.keyboard.down('s');
    await page.keyboard.press('1');
    await game.frames(12);
    await page.keyboard.up('s');
    const { position: to } = await game.view();
    const walked = Math.hypot(to.x - from.x, to.z - from.z);
    await game.frames(10);
    const hp = (enemies) => enemies.find(({ id }) => id === targetId).hp;
    assert.ok(hp((await game.view()).enemies) < hp(before), 'the spell never landed');
    const steps = 0.6 * WORLD_DATA.player.speed;
    assert.ok(walked > steps * 0.85, `the Mage walked ${walked.toFixed(2)} m instead of ${steps.toFixed(2)} m`);
  });
});

test('the last hero is remembered, and a run from the old crypt ends with an explanation', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const chosen = () => page.locator('#hero-button-label').textContent();
    // Nobody goes below here, so there is no crypt to wait for.
    const load = async () => {
      await page.waitForFunction(() => window.__villageReady === true);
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

    await page.evaluate(([key, version]) => localStorage.setItem(key, JSON.stringify({ version, roomId: 'hub' })), [CHECKPOINT_KEY, CHECKPOINT_VERSION - 1]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await load();
    assert.match(await page.locator('#toast').textContent(), /crypt has been dug anew/i);
    assert.equal(await page.locator('#area-name').textContent(), 'Ravenrest Village');
    assert.equal(await chosen(), 'Berserker');
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), CHECKPOINT_KEY), null);
    assert.equal((await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), HERO_PREFS_KEY)).heroId, 'berserker');
  });
});

// A fresh run with the first west rooms behind the hero and two skills learned.
async function enterWith(page, origin, heroId, ...skills) {
  const game = await openGame(page, `${origin}/?e2e&seed=1`);
  await game.chooseHero(heroId);
  const learned = await page.evaluate((ids) => {
    window.__cryptTest.enterDungeon();
    window.__cryptTest.openGateById('entry-corridor');
    for (const [x, z] of [[-26, 9], [-47, 5], [-47, -8]]) {
      window.__cryptTest.placeAt(x, z);
      window.__cryptTest.clearRoom();
    }
    window.__cryptTest.placeAt(0, 8);
    return ids.map((id) => window.__cryptTest.learnSkill(id).ok);
  }, skills);
  assert.ok(learned.every(Boolean), `${heroId} learned ${learned}`);
  await game.frames(4);
  return game;
}

test('a blink works inside a corridor too', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await enterWith(page, origin, 'mage', 'clear_mind', 'blink');
    assert.equal(await page.evaluate(() => window.__cryptTest.openGateById('west-corridor')), true);
    await game.frames(20);
    await page.evaluate(() => window.__cryptTest.placeAt(-16, 8));
    await game.frames(2);
    const from = (await game.view()).position;
    await page.keyboard.press('8');
    await game.frames(12);
    const { companions, position, windowRuntimeErrors } = await game.view();
    assert.ok(Math.hypot(position.x - from.x, position.z - from.z) > 1.5, 'the blink went nowhere');
    const image = companions.find(({ kind }) => kind === 'image');
    assert.ok(Math.hypot(image.x - from.x, image.z - from.z) < 1, 'the image stands where the mage was');
    assert.deepEqual(windowRuntimeErrors, []);
  });
});

test('the bell ends whatever a skill was about to do', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await enterWith(page, origin, 'knight', 'iron_skin', 'shield_wall');
    await page.keyboard.press('e');
    await game.frames(1);
    await page.keyboard.press('7');
    await game.frames(1);
    await page.keyboard.press('e');
    await game.frames(30);
    const { bellRung, hero, windowRuntimeErrors } = await game.view();
    assert.deepEqual([bellRung, hero.learned], [true, []]);
    assert.deepEqual(windowRuntimeErrors, []);
  });
});
