import { strict as assert } from 'node:assert';
import { resolveKit } from '../../src/game/heroes.js';
import { HERO_PREFS_KEY } from '../../src/hero-prefs.js';
import { pathTo } from '../../src/game/skill-tree.js';
import { CHECKPOINT_KEY, CHECKPOINT_VERSION } from '../../src/save-game.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { withBrowserPage } from './harness.mjs';
import { openGame } from './player.mjs';
import test from './side-by-side.mjs';

const { roster } = WORLD_DATA.heroes;
const BOW_PATH = pathTo(roster.beastmaster, 'giant_crossbow');
const ALPHA_PATH = pathTo(roster.beastmaster, 'the_alpha');

test('a hero is chosen in town, earns key 3, and spends skill points', { timeout: 120_000 }, async () => {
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

    // The Mage starts with neither fire nor frost on key 3.
    await game.chooseHero('mage');
    assert.match(await page.locator('[data-ability="signature"]').getAttribute('aria-label'), /Gravity Well/);
    await game.chooseHero('beastmaster');
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await game.frames(4);

    // The hero is locked during a run, and key 3 has to be earned.
    await page.keyboard.press('k');
    assert.equal(await page.locator('[data-hero]').count(), 0);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => window.__cryptTest.setHero('mage').ok), false);
    await page.keyboard.press('3');
    await game.frames(2);
    assert.match((await game.view()).toast, /clear a room in a wing to earn call the pack/i);
    await page.evaluate(() => {
      // Past the Bell Keeper, who has a test of their own.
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
    await page.keyboard.press('4');
    await game.frames(2);
    assert.match((await game.view()).toast, /nothing on key 4 yet/i);
    await page.keyboard.press('k');
    const tile = (id) => page.locator(`[data-tile="${id}"]`);
    const learn = (id) => page.locator(`[data-learn="${id}"]`);
    await tile('the_bull').click();
    await learn('the_bull').click({ force: true });
    assert.equal(await points.textContent(), 'Put 4 more points into Pack Leader first.');
    assert.deepEqual(await learned(), []);
    await tile('second_wolf').click();
    await learn('second_wolf').click();
    // What the next level changes stands out.
    const next = page.locator('.skill-panel', { has: learn('second_wolf') }).locator('.skill-next');
    assert.match(await next.textContent(), /^Level 2 /);
    assert.ok(await next.locator('b').count() > 0);
    await learn('second_wolf').click();
    // At the third level it becomes one of two things, and either has its own button.
    const endings = page.locator('button.skill-version');
    assert.equal(await endings.count(), 2);
    await endings.first().click({ force: true });
    assert.equal(await points.textContent(), 'The next level of Second Wolf costs 3 points.');
    // It says so where there is no room for a fourth column and the reader scrolled down, too.
    const wide = page.viewportSize();
    await page.setViewportSize({ width: 760, height: 700 });
    await page.locator('.skill-ultimate').first().click();
    assert.equal(await points.textContent(), 'Unlocks at level 13, with 5 more points in Pack Leader.');
    assert.ok((await points.boundingBox()).y > 0, 'scrolled out of view');
    await page.setViewportSize(wide);
    // Points come back one level at a time.
    await tile('second_wolf').click();
    await page.locator('[data-undo="second_wolf"]').click();
    assert.deepEqual(await learned(), ['second_wolf']);
    await learn('second_wolf').click();
    assert.equal(await tile('second_wolf').locator('.is-filled').count(), 2);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#hero-badge').textContent(), '1');
    // Four points in the first row, and the second one brings a new ability to the bar.
    await page.keyboard.press('k');
    await tile('up_again').click();
    await learn('up_again').click();
    await tile('the_alpha').click();
    await learn('the_alpha').click({ force: true });
    assert.equal(await points.textContent(), 'The Alpha costs 1 point.');
    await page.keyboard.press('Escape');
    // What is settled stays.
    await page.evaluate(() => {
      for (const z of [5, -8]) {
        window.__cryptTest.placeAt(-47, z);
        window.__cryptTest.clearRoom();
      }
    });
    await game.frames(4);
    await page.keyboard.press('k');
    assert.equal(await page.locator('.skill-undo').count(), 0);
    await tile('second_wolf').click();
    await page.locator('[data-version="second_wolf.third_wolf"]').click();
    assert.deepEqual(await learned(), ['second_wolf', 'second_wolf', 'up_again', 'second_wolf.third_wolf']);
    assert.equal(await endings.count(), 0, 'the other one is gone');
    assert.equal(await page.locator('.skill-undo').count(), 1);
    await tile('the_alpha').click();
    await learn('the_alpha').click();
    await page.keyboard.press('Escape');
    assert.ok((await game.view()).ready.includes('skill1'));
    assert.equal(await page.locator('[data-ability="skill1"]').getAttribute('data-level'), '1');
    assert.match(await page.locator('[data-ability="skill1"]').getAttribute('title'), /as big as a house/);

    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

// Everything Ranger Rowan says from now on, by its name in data/guide.json.
const { lines } = WORLD_DATA.guide;
async function listen(page) {
  await page.evaluate(() => {
    const words = document.querySelector('#dialogue-copy');
    window.__heard = [];
    new MutationObserver(() => window.__heard.push(words.textContent)).observe(words, { childList: true });
  });
  return async () => (await page.evaluate(() => window.__heard)).map((words) => Object.keys(lines).find((id) => lines[id] === words) ?? words);
}

test('Ranger Rowan leads the hero to the bell, speaks at every step, and is gone in a wing', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e`);
    const heard = await listen(page);
    const distance = ({ guide, position }) => Math.hypot(guide.x - position.x, guide.z - position.z);
    assert.equal((await game.view()).guide, null, 'the one in the village is somebody else');
    await page.evaluate(() => window.__cryptTest.enterDungeon());
    await game.frames(20);
    assert.ok(distance(await game.view()) < 2.5, 'beside the hero');
    assert.deepEqual(await heard(), ['arrive']);
    assert.ok(await page.locator('#dialogue-card').isVisible());
    // Nobody waits for them.
    await game.openGate('entry-corridor');
    await game.walkTo({ x: 0, z: 14.6 });
    await game.frames(24);
    const inHub = await game.view();
    assert.equal(inHub.roomId, 'hub');
    assert.ok(inHub.guide.z < 17.5, 'came along through the gate');
    assert.ok(distance(inHub) > 3, 'out of the way of the fight');
    assert.deepEqual(await heard(), ['arrive', 'keeper']);

    await page.evaluate(() => window.__cryptTest.clearRoom());
    await game.openGate('west-corridor');
    await game.frames(14);
    assert.equal((await heard()).at(-1), 'goodbye', 'whoever leaves early hears it as well');
    await game.walkTo({ x: -22, z: 8 });
    const inWing = await game.view();
    assert.deepEqual([inWing.roomId, inWing.guide], ['westGate', null]);
    await page.evaluate(() => window.__cryptTest.clearRoom());
    await game.openGate('west-corridor');
    await game.walkTo({ x: -8, z: 8 });
    await game.frames(10);
    const back = await game.view();
    assert.deepEqual([back.roomId, back.guide], ['hub', null], 'nobody comes twice');
    assert.equal(new Set(await heard()).size, (await heard()).length, 'every line is said once');
    assert.deepEqual(back.windowRuntimeErrors, []);
  });
});

test('the Bell Keeper teaches skills, gear, and drafts, one glowing button after the other', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=hub&hero=knight`);
    const [button, weapon, draft] = [page.locator('#hero-button'), page.locator('[data-gear="weapon"]'), page.locator('#draft-slot')];
    const glowing = async () => Promise.all([button, weapon, draft].map(async (one) => (await one.getAttribute('class')).includes('is-calling')));
    await game.frames(4);
    assert.equal((await game.view()).objectives.title, 'Defeat the Bell Keeper');
    assert.deepEqual(await glowing(), [false, false, false], 'there is nothing to spend yet');
    const heard = await listen(page);
    await game.fight();
    await game.frames(24);
    const { hero, objectives, loot, toast } = await game.view();
    assert.deepEqual([hero.points, hero.pointsLeft, hero.learned], [3, 3, []]);
    assert.deepEqual(loot.map(({ itemId }) => itemId).sort(), [...Array(5).fill('healingDraft'), 'rustedBlade']);
    assert.equal(objectives.title, 'Learn a skill');
    // It waits until the last blow has been read.
    assert.match(toast, /skill point\. press k/i);
    assert.deepEqual(await glowing(), [true, false, false]);
    assert.equal(await page.locator('#hero-badge').textContent(), '3');

    await button.click();
    assert.equal(await page.locator('.hero-points').textContent(), '3 points to spend. Click on a glowing skill.');
    const calling = page.locator('.skill-tile.is-calling');
    // The first row of every branch.
    assert.equal(await calling.count(), 9);
    const id = await calling.first().getAttribute('data-tile');
    await calling.first().click();
    await page.locator(`[data-learn="${id}"]`).click();
    assert.equal(await calling.count(), 0);
    await page.keyboard.press('Escape');
    await game.frames(4);
    for (const { x, z } of (await game.view()).loot.filter(({ collected }) => !collected)) {
      await game.walkTo({ x, z });
      await game.frames(12);
    }
    const armed = await game.view();
    assert.deepEqual([armed.hero.learned, armed.gear.weapon?.itemId, armed.drafts], [[id], 'rustedBlade', 5]);
    assert.equal(armed.objectives.title, 'Look at your gear');
    // Rowan says so, and no message says it again.
    assert.doesNotMatch(armed.toast, /press i/i);
    await page.evaluate((line) => window.__play.until(() => window.__heard.includes(line), { frames: 200 }), lines.gear);
    assert.deepEqual(await heard(), ['keeper', 'point', 'husks', 'drafts', 'gear']);
    assert.deepEqual(await glowing(), [false, true, false]);

    await page.keyboard.press('i');
    await page.keyboard.press('Escape');
    await game.frames(4);
    assert.equal((await game.view()).objectives.title, 'Claim the two seals');
    await game.frames(16);
    assert.equal((await heard()).at(-1), 'goodbye');
    assert.deepEqual(await glowing(), [false, false, false], 'nobody has to drink when they are well');
    await page.evaluate(() => window.__cryptTest.damagePlayer(70));
    await game.frames(4);
    assert.deepEqual(await glowing(), [false, false, true]);
    await page.keyboard.press('q');
    await game.frames(4);
    assert.deepEqual(await glowing(), [false, false, false]);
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
      window.__cryptTest.clearRoom();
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

    // Call the Pack brings a fallen wolf back at once, and two more with it.
    await strikeDown(-47, 9);
    // Nobody comes back by themselves while the room is held.
    await game.frames(40);
    assert.equal((await game.view()).companions[0].down, true, 'the wolf never fell again');
    await game.pressUntil('3', ({ companions }) => companions.length > 1, 'call the pack');
    const called = (await game.view()).companions.map(({ kind, down }) => [kind, down]);
    assert.deepEqual(called, [['wolf', false], ['wolf', false], ['wolf', false]]);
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
      assert.ok(Math.abs(maxHp - standard[index].maxHp * enemyHpMult) <= 1, `${id} is not tougher`);
    });
    assert.match(await page.locator('#player-status').textContent(), /HEROIC/);
    assert.equal(await page.evaluate(() => window.__cryptTest.setDifficulty('standard').ok), false);
    assert.equal((await game.view()).difficulty, 'heroic');
  });
});

test('the last hero is remembered, and a run from an older version ends with an explanation', { timeout: 120_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const chosen = () => page.locator('#hero-button-label').textContent();
    // As players get it, with the picture on the card and everything built behind it.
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

    await page.evaluate(([key, version]) => localStorage.setItem(key, JSON.stringify({ version, roomId: 'hub' })), [CHECKPOINT_KEY, CHECKPOINT_VERSION - 1]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await load();
    assert.match(await page.locator('#toast').textContent(), /gear works in a new way, so your last run cannot go on/i);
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
    for (const [x, z] of [[0, 12], [-26, 9], [-47, 5], [-47, -8]]) {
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
    // A click on a skill shows it, and only the button beside the branches learns it.
    const wide = page.viewportSize();
    for (const [width, height] of [[1440, 900], [1280, 720], [820, 700]]) {
      await page.setViewportSize({ width, height });
      await tile('rock_hard').click();
      const [button, scrolled] = [await learn('rock_hard').boundingBox(), await page.locator('.hero-shell').evaluate(({ scrollTop }) => scrollTop)];
      assert.ok(button.y > 0 && button.y + button.height <= height && scrolled === 0, `the button is out of view at ${width} by ${height}`);
    }
    await page.setViewportSize(wide);
    // The way to fight and the ultimate of a branch are explained there, too.
    const panel = page.locator('.skill-panel');
    await page.locator('.hero-branch-name', { hasText: 'Thrower' }).click();
    assert.match(await panel.textContent(), /key 1.*Thrower/i);
    await page.locator('.skill-ultimate', { hasText: 'World Breaker' }).click();
    assert.match(await panel.textContent(), /key R.*World Breaker.*Unlocks at level 13/i);
    await tile('boulder').click();
    assert.deepEqual(await learned(), []);
    await learn('boulder').click({ force: true });
    assert.equal(await page.locator('.hero-points').textContent(), 'Put 4 more points into Earthshaker first.');
    await tile('rock_hard').click();
    await learn('rock_hard').click();
    await learn('rock_hard').click();
    // The third level is one of two things, each with a button of its own.
    assert.equal(await page.locator('button.skill-version').count(), 2);
    await tile('head_start').click();
    await learn('head_start').click();
    await tile('boulder').click();
    await learn('boulder').click();
    assert.deepEqual(await learned(), ['rock_hard', 'rock_hard', 'head_start', 'boulder']);
    assert.match(await page.locator('.hero-branch', { has: tile('rock_hard') }).locator('h4').textContent(), /5 points/);
    // What kept the row open takes along whoever stands in it.
    await tile('head_start').click();
    await page.locator('[data-undo="head_start"]').click();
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

test('a Bastion bashes until the shield is full, and then slams with all of it', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=forestCamp&hero=knight&branch=Bastion&ultimate=none`);
    await game.frames(2);
    const move = () => page.locator('[data-ability="attack"] small').textContent();
    const meter = page.locator('#power-meter');
    const full = async () => Number(await meter.getAttribute('aria-valuenow'));
    assert.match(await meter.textContent(), /Counterforce0%/);
    for (let press = 0; press < 4; press += 1) {
      assert.equal(await move(), 'Bash', 'no slam from a shield that is not full');
      await page.keyboard.press('1');
      await game.frames(6);
    }
    for (let wait = 0; wait < 60 && await full() < 100; wait += 1) await game.frames(6);
    assert.equal(await full(), 100, 'it fills by itself');
    assert.equal(await move(), 'Slam');
    for (let press = 0; press < 20 && await move() === 'Slam'; press += 1) {
      await page.keyboard.press('1');
      await game.frames(6);
    }
    assert.equal(await move(), 'Bash');
    assert.ok(await full() < 100, 'and all of it is spent');
    // Only the slam makes them angry. It may have been the end of the one it was meant for.
    const moods = [];
    for (const { id, dead, awake } of (await game.view()).enemies) {
      if (dead || !awake) continue;
      await page.evaluate((wanted) => window.__cryptTest.selectEnemyById(wanted), id);
      await game.frames(1);
      moods.push(await page.locator('#target-status').textContent());
    }
    assert.match(moods.join(), /ANGRY/);
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('a Sniper opens a weak spot with five shots, and then comes the big bolt', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=forestCamp&hero=beastmaster&branch=Sniper&ultimate=none`);
    await game.frames(2);
    const move = () => page.locator('[data-ability="attack"] small').textContent();
    const meter = () => page.locator('#power-meter .power-value').textContent();
    assert.equal(await meter(), '0 / 5');
    assert.equal(await page.locator('#move-pips i').count(), 0, 'the bar says it all');
    // Somebody may fall before the last shot, and then it starts over with the next one.
    let most = 0;
    for (let press = 0; press < 60 && await move() !== 'Big Bolt'; press += 1) {
      await page.keyboard.press('1');
      await game.frames(6);
      most = Math.max(most, Number.parseInt(await meter(), 10));
    }
    assert.deepEqual([await move(), await meter(), most], ['Big Bolt', '5 / 5', 5]);
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('a Paladin is exposed until their hits bring the light', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await enterWith(page, origin, 'knight', 'blinding');
    await page.evaluate(() => {
      window.__cryptTest.openGateById('west-return');
      window.__cryptTest.placeAt(-26, -7);
    });
    await game.frames(2);
    const meter = page.locator('#power-meter');
    assert.match(await meter.textContent(), /Exposed0%/);
    for (let press = 0; press < 12 && await meter.getAttribute('aria-valuenow') === '0'; press += 1) {
      await page.keyboard.press('1');
      await game.frames(8);
    }
    assert.match(await meter.getAttribute('aria-valuetext'), /^Light: [1-9]\d*%$/);
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('the Mage walks and breathes fire at the same time, and the next press blows up every flame', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=forestCamp&hero=mage&branch=Fire&ultimate=none`);
    await game.frames(2);
    const { roomId } = await game.view();
    const here = async () => (await game.view()).enemies.filter((enemy) => enemy.roomId === roomId && !enemy.dormant);
    const move = () => page.locator('[data-ability="attack"] small').textContent();
    const bolt = await move();
    await page.keyboard.press('5');
    await game.frames(14);
    const { position: from } = await game.view();
    await page.keyboard.down('s');
    await game.frames(14);
    await page.keyboard.up('s');
    const { position: to } = await game.view();
    assert.ok(Math.hypot(to.x - from.x, to.z - from.z) > 1.5, 'the Mage stood still');
    assert.match(await page.locator('#target-status').textContent(), /FLAMES ×\d/);
    const during = await here();
    await game.frames(16);
    assert.ok((await here()).some(({ hp }, index) => hp < during[index].hp), 'the fire went out on the way');
    await game.frames(50);
    assert.deepEqual([bolt, await move()], ['Bolt', 'Fireball']);
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('Rewind reaches everyone in the room, however far away', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=forestCamp&hero=mage&branch=Time&ultimate=none`);
    await game.frames(2);
    const { roomId } = await game.view();
    const here = async () => (await game.view()).enemies.filter((enemy) => enemy.roomId === roomId && !enemy.dormant);
    const move = () => page.locator('[data-ability="attack"] small').textContent();
    for (let press = 0; press < 20 && await move() !== 'Rewind'; press += 1) {
      await page.keyboard.press('1');
      await game.frames(6);
    }
    const before = await here();
    assert.ok(before.length > 1);
    await game.pressUntil('1', ({ enemies }) => before.every(({ id, hp }) => enemies.find((enemy) => enemy.id === id).hp < hp), 'rewind');
    assert.equal(await move(), 'Pulse');
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('what is learned first is on key 4, and the next one on key 5', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await enterWith(page, origin, 'beastmaster');
    const learn = (skills) => page.evaluate((ids) => ids.map((id) => window.__cryptTest.learnSkill(id).ok), skills);
    const learnedKeys = () => page.locator('[data-ability^="skill"]:not(.is-hidden)').evaluateAll((slots) => slots.map((slot) => [slot.querySelector('kbd').textContent, slot.dataset.ability]));
    assert.deepEqual(await learnedKeys(), []);
    // The Sniper's own key used to be the last one.
    assert.ok((await learn(BOW_PATH)).every(Boolean));
    await game.frames(2);
    assert.deepEqual(await learnedKeys(), [['4', 'skill3']]);
    await page.keyboard.press('5');
    await game.frames(2);
    assert.match((await game.view()).toast, /nothing on key 5 yet/i);
    await page.keyboard.press('k');
    await page.locator('[data-tile="giant_crossbow"]').click();
    assert.match(await page.locator('.skill-panel .skill-copy > span').first().textContent(), /key 4$/);
    await page.locator('[data-tile="the_alpha"]').click();
    assert.match(await page.locator('.skill-panel .skill-copy > span').first().textContent(), /goes on key 5$/);
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      for (const [x, z] of [[-47, -29], [26, 9], [50, 9], [53, -9], [53, -29]]) {
        window.__cryptTest.placeAt(x, z);
        window.__cryptTest.clearRoom();
      }
    });
    assert.ok((await learn(ALPHA_PATH)).every(Boolean));
    await page.keyboard.press('5');
    await game.frames(4);
    assert.deepEqual(await learnedKeys(), [['4', 'skill3'], ['5', 'skill1']], 'side by side, in this order');
    assert.ok(await page.locator('[data-ability="skill1"]').evaluate((slot) => slot.classList.contains('is-cooling')), 'key 5 was the second one');
    assert.deepEqual((await game.view()).windowRuntimeErrors, []);
  });
});

test('the bell ends whatever a skill was about to do', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await enterWith(page, origin, 'knight', 'coiled_spring', 'coiled_spring', 'thick_plates', 'iron_giant');
    const prompt = page.locator('#interaction');
    await game.frames(4);
    // The blade of the Bell Keeper may lie in front of the bell.
    if (!/ring the bell/i.test(await prompt.textContent())) {
      await page.keyboard.press('e');
      await game.frames(4);
    }
    assert.match(await prompt.textContent(), /ring the bell/i);
    await page.keyboard.press('e');
    await game.frames(4);
    assert.match(await prompt.textContent(), /again to take back/i);
    await page.keyboard.press('4');
    await game.frames(1);
    await page.keyboard.press('e');
    await game.frames(30);
    const { hero, windowRuntimeErrors } = await game.view();
    assert.deepEqual([hero.learned, hero.pointsLeft > 0], [[], true]);
    assert.deepEqual(windowRuntimeErrors, []);
  });
});

test('key R opens the ultimates for a Druid who is an animal, too', { timeout: 60_000 }, async () => {
  await withBrowserPage(async ({ page, origin }) => {
    const game = await openGame(page, `${origin}/?e2e&scene=forestCamp&hero=druid&branch=Predator&ultimate=none`);
    await game.frames(2);
    await page.keyboard.press(await page.locator('[data-form="wolf"]').getAttribute('data-key'));
    await game.frames(20);
    assert.equal((await game.view()).hero.effects.animal, 'wolf');
    assert.match(await page.locator('[data-ability="ultimate"]').textContent(), /UNLOCK/);
    await page.keyboard.press('r');
    await game.frames(2);
    const { hero, windowRuntimeErrors } = await game.view();
    assert.equal(hero.screenOpen, true);
    assert.deepEqual(windowRuntimeErrors, []);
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
    const game = await openGame(page, `${origin}/?e2e&scene=wardenKeep&hero=beastmaster&ultimate=none`);
    // The bell gives every point back, to put into two branches instead of one.
    await page.evaluate(() => window.__cryptTest.placeAt(0, 7.6));
    await game.frames(4);
    for (let press = 0; press < 2; press += 1) {
      await page.keyboard.press('e');
      await game.frames(4);
    }
    assert.match((await game.view()).toast, /the bell gives back/i);
    const learned = await page.evaluate((ids) => ids.map((id) => window.__cryptTest.learnSkill(id).ok), [
      'second_wolf', 'up_again', 'never_enough', 'stun_ray', 'dolphin_dive', 'overload',
    ].flatMap((id) => [id, id]));
    assert.ok(learned.every(Boolean), `learned ${learned}`);
    await page.keyboard.press('r');
    await game.frames(1);
    assert.deepEqual(await page.locator('[data-unlock]').evaluateAll((buttons) => buttons.map(({ dataset }) => dataset.unlock)), ['wildHunt', 'jawsOfTheStorm']);
    assert.equal(await page.locator('.ultimate-card.is-dark').count(), 1);
    // It can wait, and key R brings it back.
    await page.locator('.hero-close').click();
    assert.deepEqual([(await game.view()).hero.ultimateId, (await game.view()).hero.screenOpen], [null, false]);
    await game.unlockUltimate({ branches: [1, 0, 2] });
    const { hero, windowRuntimeErrors } = await game.view();
    assert.deepEqual([hero.ultimateId, hero.effects.charge], ['jawsOfTheStorm', 1]);
    await page.keyboard.press('k');
    assert.equal(await page.locator('.skill-ultimate.is-closed').count(), 2);
    assert.deepEqual(windowRuntimeErrors, []);
  });
});
