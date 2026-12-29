import { strict as assert } from 'node:assert';
import { INTERACT_RADII, gateTravelsAlongZ, gateWallPosition } from '../../src/game/world-rules.js';
import { createDodger, nextSkill, worthUsing } from '../../src/game/delve-route.js';
import { resolveKit } from '../../src/game/heroes.js';
import { WORLD_DATA } from '../../src/world-data.js';
import { createWalkable, findPath } from '../support/dungeon-map.mjs';

// The game caps one frame at 50 ms of game time, so this is its largest step.
const FRAME_MS = 50;
const PLAYER_CLEARANCE = 0.8;
const { rooms, corridors } = WORLD_DATA.map;

// The camera follows from a fixed angle until the player drags it, so each key
// always moves the player along the same world direction.
const KEY_DIRECTIONS = { w: [-0.66, -0.75], s: [0.66, 0.75], a: [-0.75, 0.66], d: [0.75, -0.66] };
const KEY_COMBINATIONS = ['w', 's', 'a', 'd', 'wa', 'wd', 'sa', 'sd'].map((combination) => {
  const keys = [...combination];
  const x = keys.reduce((sum, key) => sum + KEY_DIRECTIONS[key][0], 0);
  const z = keys.reduce((sum, key) => sum + KEY_DIRECTIONS[key][1], 0);
  const length = Math.hypot(x, z);
  return { keys, x: x / length, z: z / length };
});

// Plays the rendered client the way a person does: WASD, clicks, number keys,
// and E. Game time only moves through frames(), so results do not depend on
// how fast the machine renders.
export async function openGame(page, url) {
  const walkable = createWalkable(PLAYER_CLEARANCE);
  await page.clock.install();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__gameReady === true);
  await page.clock.pauseAt(Date.now() + 60_000);

  const frames = async (count = 1) => {
    for (let frame = 0; frame < count; frame += 1) await page.clock.fastForward(FRAME_MS);
  };
  const view = (options) => page.evaluate((only) => {
    const target = document.querySelector('#target-card');
    return {
      ...window.__cryptTest.snapshot(only),
      target: target.classList.contains('is-hidden') ? null : document.querySelector('#target-name').textContent,
      toast: document.querySelector('#toast').textContent,
      ready: [...document.querySelectorAll('[data-ability]:not(.is-hidden)')]
        .filter((slot) => slot.querySelector('strong').textContent === 'READY')
        .map((slot) => slot.dataset.ability),
      draftSlot: [...document.querySelectorAll('[data-inventory-slot]')]
        .findIndex((slot) => slot.getAttribute('aria-label').startsWith('Gravebloom Draft')),
    };
  }, options);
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

  let held = [];
  async function hold(keys) {
    for (const key of held.filter((candidate) => !keys.includes(candidate))) await page.keyboard.up(key);
    for (const key of keys.filter((candidate) => !held.includes(candidate))) await page.keyboard.down(key);
    held = keys;
  }
  async function steer(from, to) {
    const alignment = ({ x, z }) => x * (to.x - from.x) + z * (to.z - from.z);
    await hold(KEY_COMBINATIONS.reduce((best, next) => (alignment(next) > alignment(best) ? next : best)).keys);
  }

  // Walks around furniture to the target, or to the closest standing point
  // when the target is a solid object such as a chest.
  async function walkTo(target) {
    let state = await whereabouts();
    // The village has wide roads, and whoever asks names a spot on them.
    const path = state.mode === 'town' ? [{ ...target }] : findPath(walkable, state.position, target);
    const end = path.at(-1);
    assert.ok(
      Math.hypot(end.x - target.x, end.z - target.z) <= INTERACT_RADII.chest,
      `no way on foot from ${state.roomId} to (${target.x}, ${target.z}); furniture blocks it near (${end.x}, ${end.z})`,
    );
    const describe = () => `(${target.x}, ${target.z}) from ${state.roomId} (${state.position.x.toFixed(2)}, ${state.position.z.toFixed(2)})`;
    for (let budget = 200 + path.length * 6; path.length > 0; budget -= 1) {
      assert.ok(budget > 0, `the player got stuck walking to ${describe()}`);
      const [next] = path;
      if (Math.hypot(next.x - state.position.x, next.z - state.position.z) < 0.3) {
        path.shift();
        continue;
      }
      await steer(state.position, next);
      await frames();
      state = await whereabouts();
      assert.equal(state.failed, false, `the player died walking to ${describe()}`);
      if (state.finished) break;
    }
    await hold([]);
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

  // Opens the skill trees, spends every point the way nextSkill() would, and
  // goes back to the game.
  async function spendPoints(branches) {
    const next = async () => {
      const { hero } = await view();
      return nextSkill(WORLD_DATA.heroes.roster[hero.id], hero, branches);
    };
    if (await next() === null) return;
    await page.keyboard.press('k');
    for (let skillId = await next(); skillId; skillId = await next()) {
      await page.locator(`[data-skill="${skillId}"]`).click();
      assert.ok((await view()).hero.learned.includes(skillId), `could not learn ${skillId}`);
    }
    await page.keyboard.press('Escape');
    await frames(1);
  }

  async function chooseHero(heroId, { path = null } = {}) {
    await page.keyboard.press('k');
    await page.locator(`[data-hero="${heroId}"]`).click();
    if (path) await page.locator(`[data-signature="${path}"]`).click();
    await page.keyboard.press('Escape');
    await frames(2);
    assert.equal((await view()).hero.id, heroId);
  }

  // Fights everyone in the current room, stepping out of most marks on the floor.
  async function fight({ dodges = 2 } = {}) {
    const dodge = createDodger(dodges);
    for (let turn = 0; turn < 6000; turn += 1) {
      const state = await view({ onlyHere: true });
      assert.equal(state.failed, false, `the ${state.hero.id} died in ${state.roomId}`);
      const here = state.enemies.filter(({ dead }) => !dead);
      if (here.every(({ called }) => called)) return hold([]);
      const { abilities } = resolveKit(WORLD_DATA.heroes, { ...state.hero, heroId: state.hero.id });
      const distanceTo = ({ x, z }) => Math.hypot(x - state.position.x, z - state.position.z);
      const [foe] = here.filter(({ dormant }) => !dormant).sort((first, second) => distanceTo(first) - distanceTo(second));
      const health = state.playerHp / state.playerMaxHp;
      if (health < 0.5 && state.draftSlot >= 0) await page.locator(`[data-inventory-slot="${state.draftSlot}"]`).click();

      const away = dodge(state.position, state.threats, {
        speed: WORLD_DATA.player.speed, canStand: ({ x, z }) => walkable(x, z),
      });
      if (away) {
        await steer(state.position, away);
        await frames(1);
        continue;
      }
      if (!foe) {
        await hold([]);
        await frames(2);
        continue;
      }
      const distance = distanceTo(foe);
      if (distance > Math.min(abilities.attack.range - 0.4, 6.5)) await steer(state.position, findPath(walkable, state.position, foe)[3] ?? foe);
      else await hold([]);

      const ready = (slot) => state.ready.includes(slot);
      const reaches = (slot) => ready(slot) && worthUsing(abilities[slot], { distance, health });
      if (ready('heal') && health < 0.6) await page.keyboard.press('4');
      else if (reaches('guard') && health < 0.85) await page.keyboard.press('5');
      else if (reaches('signature')) await page.keyboard.press('6');
      else if (reaches('key3')) await page.keyboard.press('3');
      else if (reaches('key7')) await page.keyboard.press('7');
      else if (reaches('key8')) await page.keyboard.press('8');
      else if (reaches('interrupt')) await page.keyboard.press('2');
      else if (reaches('attack')) await page.keyboard.press('1');
      await frames(2);
    }
    return assert.fail('the fight did not end');
  }

  async function takePassage(passageId) {
    const { position: [x, z], to } = WORLD_DATA.passages.find(({ id }) => id === passageId);
    await walkTo({ x, z });
    await pressUntil('e', ({ roomId }) => roomId === to.roomId, `take ${passageId}`);
  }

  return {
    frames, view, screenshot, walkTo, pressUntil, openGate, openChest, chooseHero, spendPoints, fight, select, takePassage,
  };
}
