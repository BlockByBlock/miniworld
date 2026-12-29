import { strict as assert } from 'node:assert';
import { INTERACT_RADII, gateTravelsAlongZ, gateWallPosition } from '../../src/game/world-rules.js';
import { nextSkill, nextUltimate } from '../../src/game/delve-route.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { createWalkable, findPath } from '../support/dungeon-map.mjs';

const PLAYER_CLEARANCE = 0.8;
const { rooms, corridors } = WORLD_DATA.map;

// Plays the rendered client the way a person does: WASD, clicks, number keys,
// and E. Game time only moves through frames(), so results do not depend on
// how fast the machine renders. What takes many frames, such as walking and
// fighting, happens inside the page, in autoplay.js.
export async function openGame(page, url) {
  const walkable = createWalkable(PLAYER_CLEARANCE);
  await page.clock.install();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__gameReady === true);
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.evaluate(async (path) => { window.__play = await import(path); }, '/tests/browser/autoplay.js');

  const frames = (count = 1) => page.evaluate((many) => window.__play.frames(many), count);
  const view = (options) => page.evaluate((only) => window.__play.view(only), options);
  const whereabouts = () => page.evaluate(() => window.__cryptTest.whereabouts());

  async function screenshot(path) {
    await page.evaluate(() => {
      // The shadows baked at startup were skipped along with everything else.
      if (window.__skipDrawing && !window.__shadeDrawn) {
        window.__skipDrawing = false;
        window.__cryptTest.restoreShade();
        window.__shadeDrawn = true;
      }
      window.__skipDrawing = false;
    });
    await frames();
    await page.screenshot({ path });
    await page.evaluate(() => { window.__skipDrawing = true; });
  }

  // Walks around furniture to the target, or to the closest standing point
  // when the target is a solid object such as a chest.
  async function walkTo(target) {
    const state = await whereabouts();
    // The village has wide roads, and whoever asks names a spot on them.
    const path = state.mode === 'town' ? [{ ...target }] : findPath(walkable, state.position, target);
    const end = path.at(-1);
    assert.ok(
      Math.hypot(end.x - target.x, end.z - target.z) <= INTERACT_RADII.chest,
      `no way on foot from ${state.roomId} to (${target.x}, ${target.z}); furniture blocks it near (${end.x}, ${end.z})`,
    );
    const { problem, position, roomId } = await page.evaluate((way) => window.__play.follow(way), path);
    assert.equal(problem, null, `the player ${problem} walking to (${target.x}, ${target.z}) from ${roomId} (${position.x.toFixed(2)}, ${position.z.toFixed(2)})`);
  }

  async function pressUntil(key, done, goal) {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await page.keyboard.press(key);
      await frames(4);
      if (done(await view())) return;
    }
    assert.fail(`pressing ${key} did not ${goal}; the game said "${(await view()).toast}"`);
  }

  async function openGate(corridorId) {
    const corridor = corridors.find(({ id }) => id === corridorId);
    const { roomId } = await view();
    const [room, adjoining] = [true, false].map((here) => (
      rooms.find(({ id }) => corridor.connects.includes(id) && (id === roomId) === here)));
    const alongZ = gateTravelsAlongZ(room, adjoining);
    const wall = gateWallPosition(corridor, room, adjoining, alongZ);
    const inward = (axis) => 1.3 * Math.sign(room[`min${axis}`] + room[`max${axis}`] - adjoining[`min${axis}`] - adjoining[`max${axis}`]);
    await walkTo(alongZ ? { x: wall.x, z: wall.z + inward('Z') } : { x: wall.x + inward('X'), z: wall.z });
    await pressUntil('e', ({ gates }) => gates.find((gate) => gate.corridorId === corridorId).open, `open ${corridorId}`);
  }

  async function openChest(chestId) {
    const [x, z] = WORLD_DATA.chests.find(({ id }) => id === chestId).position;
    await walkTo({ x, z });
    await pressUntil('e', ({ chests }) => chests.find(({ id }) => id === chestId).opened, `open ${chestId}`);
  }

  // Clicks an enemy's body, which stands just below its nameplate.
  async function select(name) {
    const nameplate = page.locator('.enemy-nameplate:not(.is-hidden)', { hasText: name }).first();
    for (const below of [50, 38, 62, 28]) {
      if (await nameplate.count() === 0) return;
      const { left, top } = await nameplate.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left + rect.width / 2, top: rect.bottom };
      });
      await page.mouse.click(left, top + below);
      await frames(2);
      if ((await view()).target === name) return;
    }
  }

  // Opens the skill trees, spends every point the way nextSkill() would, goes back
  // to the game, and unlocks an ultimate when it is time. A `plan` is what
  // nextSkill() takes: which branches come first, and which version of each skill.
  async function spendPoints(plan) {
    const next = async () => {
      const { hero } = await view();
      return nextSkill(WORLD_DATA.heroes.roster[hero.id], hero, plan);
    };
    if ((await view()).hero.screenOpen) await unlockUltimate(plan);
    if (await next() !== null) {
      await page.keyboard.press('k');
      for (let entry = await next(); entry; entry = await next()) {
        const { length } = (await view()).hero.learned;
        // In rows, a skill has to be opened first. One of the two versions of a skill
        // has a button of its own.
        const [skillId, version] = entry.split('.');
        const tile = page.locator(`[data-tile="${skillId}"]`);
        const isInRows = await tile.count() > 0;
        if (isInRows) await tile.click();
        await page.locator(version ? `[data-version="${entry}"]` : `[data-${isInRows ? 'learn' : 'skill'}="${entry}"]`).click();
        assert.equal((await view()).hero.learned.slice(length).join(), entry, `could not learn ${entry}`);
      }
      await page.keyboard.press('Escape');
      await frames(1);
    }
    await unlockUltimate(plan);
  }

  // The screen comes by itself, or with key R. It asks when more than one is open.
  async function unlockUltimate(plan) {
    const { hero } = await view();
    const wanted = nextUltimate(WORLD_DATA.heroes.roster[hero.id], hero, plan);
    if (!hero.screenOpen) {
      if (!wanted) return;
      await page.keyboard.press('r');
    }
    const unlock = page.locator(`[data-unlock="${wanted}"]`);
    if (await unlock.count() > 0) await unlock.click();
    await page.locator('.is-mine .ultimate-go').click();
    assert.ok((await view()).hero.ultimateId, 'no ultimate was unlocked');
    // It goes off once, for show.
    await frames(40);
  }

  async function chooseHero(heroId) {
    await page.keyboard.press('k');
    await page.locator(`[data-hero="${heroId}"]`).click();
    await page.keyboard.press('Escape');
    await frames(2);
    assert.equal((await view()).hero.id, heroId);
  }

  // Fights everyone in the current room, stepping out of `dodges` of every three
  // marks on the floor.
  async function fight({ dodges = 2 } = {}) {
    assert.equal(await page.evaluate((share) => window.__play.fight(share), dodges), null);
  }

  async function takePassage(passageId) {
    const { position: [x, z], to } = WORLD_DATA.passages.find(({ id }) => id === passageId);
    await walkTo({ x, z });
    await pressUntil('e', ({ roomId }) => roomId === to.roomId, `take ${passageId}`);
  }

  return {
    frames, view, screenshot, walkTo, pressUntil, openGate, openChest, chooseHero, spendPoints, unlockUltimate, fight, select, takePassage,
  };
}
