import { strict as assert } from 'node:assert';
import test from 'node:test';
import { resolveKit } from '../../src/game/heroes.js';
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
      // For whoever fights with a chain of moves, it is the first of them.
      const [first] = resolveKit(WORLD_DATA.heroes, { heroId }).chain ?? [hero.abilities.attack];
      assert.equal(label, first.short ?? first.name);
    }

    // The Mage starts with neither fire nor frost on key 5.
    await game.chooseHero('mage');
    assert.match(await page.locator('[data-ability="signature"]').getAttribute('aria-label'), /Gravity Well/);
    await game.chooseHero('beastmaster');
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await game.frames(4);

    // The hero is locked during a run, and key 5 has to be earned.
    await page.keyboard.press('k');
    assert.equal(await page.locator('[data-hero]').count(), 0);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => window.__cryptTest.setHero('mage').ok), false);
    await page.keyboard.press('5');
    await game.frames(2);
    assert.match((await game.view()).toast, /clear a room to earn call the pack/i);
    await page.evaluate(() => {
      window.__cryptTest.openGateById('entry-corridor');
      window.__cryptTest.placeAt(0, 12);
      window.__cryptTest.openGateById('west-corridor');
      window.__cryptTest.placeAt(-26, 9);
      window.__cryptTest.clearRoom();
    });
    await game.frames(2);
    // The news of a new level waits until this has been read.
    assert.match((await game.view()).toast, /you earned call the pack/i);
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
    const skill = (id) => page.locator(`[data-skill="${id}"]`);
    // A skill waits for a level of the first one in its branch, and says which.
    await skill('go_for_the_throat').click({ force: true });
    assert.equal(await points.textContent(), 'Raise Second Bite to level 2 first.');
    assert.deepEqual(await learned(), []);
    await skill('second_bite').click();
    // What the next level changes stands out.
    const next = skill('second_bite').locator('.skill-next');
    assert.match(await next.textContent(), /^Level 2 /);
    assert.ok(await next.locator('b').count() > 0);
    await skill('second_bite').click();
    // At the third level it becomes one of two things, and either has its own button.
    await skill('second_bite').click({ force: true });
    assert.equal(await points.textContent(), 'Second Bite becomes one of two things now. Pick one of them.');
    assert.equal(await page.locator('button.skill-version').count(), 2);
    await page.locator('[data-version="second_bite.blood_scent"]').click();
    assert.deepEqual(await learned(), ['second_bite', 'second_bite', 'second_bite.blood_scent']);
    assert.equal(await page.locator('[data-version="second_bite.hungry"]').count(), 0, 'the other one is gone');
    await skill('go_for_the_throat').click({ force: true });
    assert.equal(await points.textContent(), 'Go for the Throat costs 1 point.');
    // It says so where the branches are stacked and the reader scrolled down, too.
    const wide = page.viewportSize();
    await page.setViewportSize({ width: 760, height: 700 });
    await skill('alpha').click({ force: true });
    assert.equal(await points.textContent(), 'Raise Second Bite to level 4 first.');
    assert.ok((await points.boundingBox()).y > 0, 'scrolled out of view');
    await page.locator('.skill-ultimate').first().click({ force: true });
    assert.equal(await points.textContent(), 'Unlocks at level 13, with 4 more points in Pack.');
    await page.setViewportSize(wide);
    // Points come back one at a time, and with them the choice between the two.
    await page.locator('[data-undo="second_bite"]').click();
    await skill('go_for_the_throat').click();
    await skill('go_for_the_throat').click();
    assert.equal(await skill('go_for_the_throat').locator('.is-filled').count(), 2);
    assert.deepEqual(await learned(), ['second_bite', 'second_bite', 'go_for_the_throat', 'go_for_the_throat']);
    // Every skill but the first hangs from the first, and only the way to this one is lit.
    const rows = (which) => page.locator(`.hero-branch ${which} > .skill`).evaluateAll((nodes) => nodes.map(({ dataset }) => dataset.skill));
    assert.deepEqual(await rows('.is-side.is-taken'), ['go_for_the_throat']);
    assert.deepEqual(await rows('.is-passed'), ['second_bite']);
    assert.match(await skill('alpha').textContent(), /Second Bite 4/);
    // The first skill takes the ones along that need it.
    await page.locator('[data-undo="second_bite"]').click();
    assert.deepEqual(await learned(), ['second_bite']);
    await skill('second_bite').click();
    await skill('go_for_the_throat').click();
    await skill('go_for_the_throat').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#hero-badge').isVisible(), false);
    // The new ability is on the bar, and what is settled stays.
    assert.ok((await game.view()).ready.includes('skill1'));
    assert.equal(await page.locator('[data-ability="skill1"]').getAttribute('data-level'), '2');
    assert.match(await page.locator('[data-ability="skill1"]').getAttribute('title'), /[\d.]+ times as hard/);
    await page.keyboard.press('k');
    assert.equal(await page.locator('.skill-undo').count(), 0);
    await page.keyboard.press('Escape');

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

test('a branch in rows opens step by step, and key 1 shows the next move of its chain', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await enterWith(page, origin, 'berserker');
    const attack = page.locator('[data-ability="attack"]');
    const learned = async () => (await game.view()).hero.learned;
    const tile = (id) => page.locator(`[data-tile="${id}"]`);
    const learn = (id) => page.locator(`[data-learn="${id}"]`);
    await page.keyboard.press('k');
    // A click on a skill shows it, and only the button below learns it.
    await tile('head_start').click();
    assert.deepEqual(await learned(), []);
    await learn('head_start').click({ force: true });
    assert.equal(await page.locator('.hero-points').textContent(), 'Put 4 more points into Earthshaker first.');
    await tile('rock_hard').click();
    await learn('rock_hard').click();
    await learn('rock_hard').click();
    // The third level is one of two things, each with a button of its own.
    assert.equal(await page.locator('button.skill-version').count(), 2);
    await tile('boulder').click();
    await learn('boulder').click();
    await tile('head_start').click();
    await learn('head_start').click();
    assert.deepEqual(await learned(), ['rock_hard', 'rock_hard', 'boulder', 'head_start']);
    assert.match(await page.locator('.hero-branch', { has: tile('rock_hard') }).locator('h4').textContent(), /5 points/);
    // What kept the row open takes along whoever stands in it.
    await tile('boulder').click();
    await page.locator('[data-undo="boulder"]').click();
    assert.deepEqual(await learned(), ['rock_hard', 'rock_hard']);
    await page.keyboard.press('Escape');

    // Three moves, one key.
    await page.evaluate(() => {
      window.__cryptTest.openGateById('west-return');
      window.__cryptTest.placeAt(-26, -7);
    });
    await game.frames(2);
    assert.equal(await page.locator('#move-pips i').count(), 3);
    const move = () => attack.locator('small').textContent();
    assert.equal(await move(), 'Bash');
    for (let press = 0; press < 20 && await move() !== 'Jump'; press += 1) {
      await page.keyboard.press('1');
      await game.frames(6);
    }
    assert.equal(await move(), 'Jump');
    assert.equal(await page.locator('#move-pips .is-done').count(), 2);
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('bash, bash, charge: the third press carries the Knight through whoever stands there', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await enterWith(page, origin, 'knight', 'big_shield');
    await page.evaluate(() => {
      window.__cryptTest.openGateById('west-return');
      window.__cryptTest.placeAt(-26, -7);
    });
    await game.frames(2);
    const move = () => page.locator('[data-ability="attack"] small').textContent();
    for (let press = 0; press < 20 && await move() !== 'Charge'; press += 1) {
      await page.keyboard.press('1');
      await game.frames(6);
    }
    const { position: from, enemies: before } = await game.view();
    await game.pressUntil('1', ({ position }) => Math.hypot(position.x - from.x, position.z - from.z) > 3, 'charge');
    const { enemies: after, windowRuntimeErrors } = await game.view();
    assert.ok(after.some(({ hp }, index) => hp < before[index].hp), 'the charge hit nobody');
    assert.deepEqual(windowRuntimeErrors, []);
  });
});

test('a blink works inside a corridor too', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await enterWith(page, origin, 'mage', 'clear_mind', 'clear_mind', 'blink');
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
    const game = await enterWith(page, origin, 'knight', 'iron_giant');
    await page.keyboard.press('e');
    await game.frames(1);
    await page.keyboard.press('7');
    await game.frames(1);
    await page.keyboard.press('e');
    await game.frames(30);
    const { hero, windowRuntimeErrors } = await game.view();
    assert.deepEqual([hero.learned, hero.pointsLeft > 0], [[], true]);
    assert.deepEqual(windowRuntimeErrors, []);
  });
});

test('the Mage trades the well on key 5 for fire or frost, and not for both', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await enterWith(page, origin, 'mage', 'shatter', 'firestarter', 'pyroclasm');
    assert.match(await page.locator('[data-ability="signature"]').getAttribute('aria-label'), /Pyroclasm/);
    await page.keyboard.press('k');
    await page.locator('[data-skill="glacial_nova"]').click({ force: true });
    assert.equal(await page.locator('.hero-points').textContent(), 'You already have Pyroclasm, and a hero can only have one of the two.');
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('an ultimate unlocks by itself, goes off once for show, and is ready for the next fight', { timeout: 90_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    // One level too early, with the points of the hero in a single branch.
    const game = await openGame(page, `${origin}/?e2e&scene=northEcho&hero=knight&ultimate=none`);
    const slot = page.locator('[data-ability="ultimate"]');
    assert.equal(await slot.isVisible(), false);
    await page.keyboard.press('r');
    await game.frames(1);
    const early = await game.view();
    assert.deepEqual([early.hero.level, early.hero.ultimateId, early.hero.screenOpen], [12, null, false]);
    assert.match(early.toast, /unlocks at level 13/i);

    await page.evaluate(() => window.__cryptTest.clearRoom());
    await game.frames(4);
    assert.equal((await game.view()).hero.screenOpen, false, 'not in the last moment of a fight');
    await game.frames(40);
    const { hero, roomId } = await game.view();
    assert.deepEqual([hero.ultimateId, hero.screenOpen], ['swordStorm', true]);
    assert.equal(await page.locator('#hero-screen-title').textContent(), 'Ultimate unlocked');
    assert.equal(await page.locator('.ultimate-card.is-mine strong').textContent(), 'Storm of Swords');
    // The other two are dark, and can still be read.
    assert.deepEqual(await page.locator('.ultimate-card.is-dark strong').allTextContents(), ['Hammer from Heaven', 'Avenging Angel']);
    assert.deepEqual(await page.locator('.ultimate-card.is-dark .ultimate-hurdle').allTextContents(), Array(2).fill('Not available this run.'));

    await page.locator('.ultimate-go').click();
    await game.frames(30);
    const show = await game.view();
    assert.ok(show.hero.effects.ultimate, 'it never went off');
    await game.frames(120);
    const after = await game.view();
    assert.deepEqual([after.hero.effects.ultimate, after.hero.effects.charge, after.roomId], [null, 1, roomId]);
    assert.ok(after.ready.includes('ultimate'));
    // It is not wasted on an empty room, and nothing gives another one.
    await page.keyboard.press('r');
    await game.frames(2);
    assert.match((await game.view()).toast, /until there is somebody to use it on/i);
    assert.equal(await page.evaluate(() => window.__cryptTest.unlockUltimate('angel').reason), 'already-unlocked');
    assert.deepEqual(after.windowRuntimeErrors, []);
  });
});

test('with two branches open, a click unlocks one and the other goes dark', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=ravenYard&hero=beastmaster&ultimate=none`);
    await page.keyboard.press('r');
    await game.frames(1);
    assert.deepEqual(await page.locator('[data-unlock]').evaluateAll((buttons) => buttons.map(({ dataset }) => dataset.unlock)), ['wildHunt', 'forestWrath']);
    assert.equal(await page.locator('.ultimate-card.is-dark').count(), 1);
    // It can wait, and key R brings it back.
    await page.locator('.hero-close').click();
    assert.deepEqual([(await game.view()).hero.ultimateId, (await game.view()).hero.screenOpen], [null, false]);
    await game.unlockUltimate({ branches: [1, 0, 2] });
    const { hero, windowRuntimeErrors } = await game.view();
    assert.deepEqual([hero.ultimateId, hero.effects.charge], ['forestWrath', 1]);
    await page.keyboard.press('k');
    assert.equal(await page.locator('.skill-ultimate.is-closed').count(), 2);
    assert.deepEqual(windowRuntimeErrors, []);
  });
});
