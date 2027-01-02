// Plays from inside the page: the same keys and the same decisions as a person at
// the keyboard. A test that pressed them from outside would spend most of its
// time on messages, several for every frame. player.mjs loads this file through
// the test server, so it shares its modules with the game it plays.
import { createDodger, createDuelist, isTimeForBombs, isTooEarly, nextSkill, nextUltimate, stepClear, worthUsing } from '../../src/game/delve-route.js';
import { resolveKit } from '../../src/game/heroes.js';
import { PARRY_USES } from '../../src/game/style-knight.js';
import { formOf } from '../../src/game/skill-tree.js';
import { findWalkPath } from '../../src/movement-contracts.js';
import { WORLD_DATA } from '../../src/world-data.js';

const { roster } = WORLD_DATA.heroes;

// The game caps one frame at 50 ms of game time, so this is its largest step.
const FRAME_MS = 50;
const PLAYER_CLEARANCE = 0.8;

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

const game = window.__cryptTest;
const { controller: clock } = window.__pwClock;
const turn = new MessageChannel();

// The page gets a turn after every frame. Files can only arrive then, and without
// it the browser holds back each of the clock's timers for 4 ms.
export async function frames(count = 1) {
  for (let frame = 0; frame < count; frame += 1) {
    await clock.fastForward(FRAME_MS);
    await new Promise((resolve) => {
      turn.port1.onmessage = resolve;
      turn.port2.postMessage(null);
    });
  }
}

// Lets the game run until something is true. Says whether that ever happened.
export async function until(isTrue, { frames: limit, every = 1 }) {
  for (let frame = 0; frame < limit; frame += every) {
    if (isTrue()) return true;
    await frames(every);
  }
  return isTrue();
}

const codeOf = (key) => (key.length > 1 ? key : /\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`);
const send = (type, key) => (document.activeElement ?? document.body)
  .dispatchEvent(new KeyboardEvent(type, { key, code: codeOf(key), bubbles: true, cancelable: true }));

function press(key) {
  send('keydown', key);
  send('keyup', key);
}

let held = [];
function hold(keys) {
  for (const key of held.filter((candidate) => !keys.includes(candidate))) send('keyup', key);
  for (const key of keys.filter((candidate) => !held.includes(candidate))) send('keydown', key);
  held = keys;
}

function steer(from, to) {
  const alignment = ({ x, z }) => x * (to.x - from.x) + z * (to.z - from.z);
  hold(KEY_COMBINATIONS.reduce((best, next) => (alignment(next) > alignment(best) ? next : best)).keys);
}

export function view(options) {
  const target = document.querySelector('#target-card');
  return {
    ...game.snapshot(options),
    target: target.classList.contains('is-hidden') ? null : document.querySelector('#target-name').textContent,
    toast: document.querySelector('#toast').textContent,
    ready: [...document.querySelectorAll('[data-ability]:not(.is-hidden)')]
      .filter((slot) => slot.querySelector('strong').textContent === 'READY')
      .map((slot) => slot.dataset.ability),
  };
}

function middleOf(roomId) {
  const { minX, maxX, minZ, maxZ } = WORLD_DATA.map.rooms.find(({ id }) => id === roomId);
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

// Walks from point to point, and says what stopped it, or null.
export async function follow(path) {
  let state = game.whereabouts();
  const { mode } = state;
  let problem = null;
  let aside = 0;
  let snags = 0;
  const goal = path.at(-1);
  const canWalk = (x, z) => game.canStand(x, z, PLAYER_CLEARANCE);
  for (let budget = 200 + path.length * 6; path.length > 0; budget -= 1) {
    const [next] = path;
    if (Math.hypot(next.x - state.position.x, next.z - state.position.z) < 0.3) {
      path.shift();
      continue;
    }
    if (budget <= 0) {
      problem = 'got stuck';
      break;
    }
    const before = state.position;
    // Every other time to another side: right behind a crate, the middle is no way out.
    if (aside > 0 && snags % 2 === 0) hold(KEY_COMBINATIONS[(snags / 2) % KEY_COMBINATIONS.length].keys);
    else steer(before, aside > 0 ? middleOf(state.roomId) : next);
    await frames();
    state = game.whereabouts();
    // The plan knows no closed gates. Whoever snags on one takes a few steps back
    // into the room, as a person would. Furniture in the way still stops them.
    const isSnagged = mode === 'dungeon' && Math.hypot(state.position.x - before.x, state.position.z - before.z) < 0.01;
    if (isSnagged && aside <= 0) {
      aside = 4;
      snags += 1;
    } else {
      aside -= 1;
      // From there the old way may lead through the same crate.
      if (aside === 0 && snags > 1) path = findWalkPath(canWalk, state.position, goal) ?? path;
    }
    if (state.failed) problem = 'died';
    // Whoever came home is somewhere else now.
    if (state.failed || state.finished || state.mode !== mode) break;
  }
  hold([]);
  return { ...state, problem };
}

// The animals a hero can turn into, by the buttons that show them: which one the hero is
// now, and which are ready.
const animalsNow = () => [...document.querySelectorAll('[data-form]:not(.is-hidden)')].map((button) => {
  const word = button.querySelector('strong').textContent;
  return { body: button.dataset.form, key: button.dataset.key, isNow: word === 'BACK' || word.endsWith('LEFT'), isReady: (word === 'CHANGE' || word.startsWith('USE')) && !button.classList.contains('is-cooling') };
});

// Fights everyone in the current room, stepping out of most marks on the floor.
// Says what went wrong, or null.
export async function fight(dodges) {
  const dodge = createDodger(dodges);
  const duelist = createDuelist(dodges);
  // Nothing in a room moves while its gates are shut.
  const known = new Map();
  const walkable = (x, z) => {
    const key = `${x},${z}`;
    if (!known.has(key)) known.set(key, game.canStand(x, z, PLAYER_CLEARANCE));
    return known.get(key);
  };
  const { hero } = view({ onlyHere: true });
  const kitAs = (animal) => resolveKit(WORLD_DATA.heroes, { ...hero, heroId: hero.id, animal });
  let kit = kitAs(null);
  let { abilities, keys } = kit;
  let animal = null;
  let changedAt = -Infinity;
  for (let turns = 0; turns < 6000; turns += 1) {
    const state = view({ onlyHere: true });
    if (state.failed) return `the ${hero.id} died in ${state.roomId}`;
    const here = state.enemies.filter(({ dead }) => !dead);
    if (here.every(({ called }) => called)) {
      hold([]);
      return null;
    }
    const distanceTo = ({ x, z }) => Math.hypot(x - state.position.x, z - state.position.z);
    const [foe] = here.filter(({ dormant }) => !dormant).sort((first, second) => distanceTo(first) - distanceTo(second));
    const health = state.playerHp / state.playerMaxHp;
    if (health < 0.5 && state.drafts > 0) document.querySelector('#draft-slot').click();

    // A Duelist parries, whatever else they are doing, and steps out of the rest.
    const isParrier = abilities.interrupt.kind === 'parry';
    const fightSoFar = {
      ...state, player: { ...state.position, hp: state.playerHp, maxHp: state.playerMaxHp }, standing: here, effects: { reward: state.reward },
    };
    if (isParrier) {
      if (duelist.isDue(fightSoFar)) press(keys.interrupt);
      // F goes around, so this takes no more than two of them.
      const { use } = duelist.pick(fightSoFar);
      for (let turned = PARRY_USES.indexOf(state.picked); PARRY_USES[turned % PARRY_USES.length] !== use; turned += 1) press('f');
    }

    const options = { speed: WORLD_DATA.player.speed, canStand: ({ x, z }) => walkable(x, z) };
    const away = isParrier ? stepClear(state.position, duelist.toLeave(fightSoFar), options) : dodge(state.position, state.threats, options);
    if (away) {
      steer(state.position, away);
      await frames(1);
      continue;
    }
    if (!foe) {
      hold([]);
      await frames(2);
      continue;
    }
    // What a Rogue has gathered, and whether Nightshade would burst now.
    const { bombs, shadows, cheapTimer } = state.hero.effects;
    if (isTimeForBombs(kit, { effects: { bombs }, standing: here })) press('f');
    // The ancient animal for a crowd or somebody big, while it lasts, and else the first one,
    // so that the ancient one has more left for the next fight.
    const animals = animalsNow();
    const body = animals.find(({ isNow }) => isNow)?.body ?? null;
    if (body !== animal) {
      animal = body;
      kit = kitAs(animal);
      ({ abilities, keys } = kit);
    }
    const isWorthIt = here.filter(({ dormant }) => !dormant).length > 2 || foe.boss || foe.champion;
    const best = [...animals].reverse().find(({ body: other, isReady, isNow }) => (isNow || isReady) && (isWorthIt || !formOf(roster[hero.id], other).lasts));
    // It may have to wait for the end of a blow.
    if (best && !best.isNow && turns - changedAt > 15) {
      changedAt = turns;
      press(best.key);
      await frames(2);
      continue;
    }
    const distance = distanceTo(foe);
    if (distance > Math.min(abilities.attack.range - 0.4, 6.5)) {
      steer(state.position, findWalkPath(walkable, state.position, foe)[3] ?? foe);
    } else hold([]);

    const ready = (slot) => state.ready.includes(slot);
    const isForLater = (slot) => ['nightshade', 'darkEnd'].includes(abilities[slot].kind) && isTooEarly(kit, slot, { shadows, hasStunned: cheapTimer > 0 });
    const reaches = (slot) => ready(slot) && worthUsing(abilities[slot], distance) && !isForLater(slot);
    const next = [
      reaches('extra') && health < (abilities.extra.kind === 'heal' ? 0.65 : 0.85) && 'extra',
      ...['ultimate', 'signature', 'skill1', 'skill2', 'skill3', 'skill4', !isParrier && 'interrupt', 'attack'].map((slot) => reaches(slot) && slot),
    ].find(Boolean);
    if (next) press(keys[next].toLowerCase());
    await frames(2);
  }
  return 'the fight did not end';
}

// The browser neither lays out nor paints a page like this, and still runs all of it.
let areEyesClosed = false;
const showPage = (isShown) => { document.body.style.contentVisibility = isShown ? '' : 'hidden'; };

export function closeEyes() {
  areEyesClosed = true;
  game.closeEyes();
  showPage(false);
}

// Clicks what a person would: a button that is on, in sight, and under nothing else.
function click(selector) {
  const button = document.querySelector(selector);
  if (!button) throw new Error(`there is no ${selector}`);
  if (button.disabled || button.getAttribute('aria-disabled') === 'true') throw new Error(`${selector} is off`);
  button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const { left, top, width, height } = button.getBoundingClientRect();
  const hit = document.elementFromPoint(left + width / 2, top + height / 2);
  if (!button.contains(hit)) throw new Error(`${selector} is under ${hit?.outerHTML.slice(0, 80) ?? 'nothing in the window'}`);
  button.click();
}

// Says what went wrong, or null.
async function onScreen(act) {
  if (areEyesClosed) showPage(true);
  try {
    await act();
    return null;
  } catch ({ message }) {
    return message;
  } finally {
    if (areEyesClosed) showPage(false);
  }
}

const heroNow = () => view({ onlyHere: true }).hero;

async function unlock(plan) {
  const hero = heroNow();
  const wanted = nextUltimate(WORLD_DATA.heroes.roster[hero.id], hero, plan);
  if (!hero.screenOpen) {
    if (!wanted) return;
    press('r');
  }
  const choice = `[data-unlock="${wanted}"]`;
  if (document.querySelector(choice)) click(choice);
  click('.is-mine .ultimate-go');
  if (!heroNow().ultimateId) throw new Error('no ultimate was unlocked');
  // It goes off once, for show.
  await frames(40);
}

export const unlockUltimate = (plan) => onScreen(() => unlock(plan));

export async function spendPoints(plan) {
  const heroOf = () => WORLD_DATA.heroes.roster[heroNow().id];
  const next = () => nextSkill(heroOf(), heroNow(), plan);
  // Most rooms leave nothing to spend.
  if (!heroNow().screenOpen && next() === null && !nextUltimate(WORLD_DATA.heroes.roster[heroNow().id], heroNow(), plan)) return null;
  return onScreen(async () => {
    if (heroNow().screenOpen) await unlock(plan);
    if (next() !== null) {
      press('k');
      for (let entry = next(); entry; entry = next()) {
        const { length } = heroNow().learned;
        // A skill has to be opened first. Either of its two versions has a button of its own.
        const [skillId, version] = entry.split('.');
        click(heroOf().forms?.[skillId] ? `[data-focus-id="form-${skillId}"]` : `[data-tile="${skillId}"]`);
        click(`[data-${version ? 'version' : 'learn'}="${entry}"]`);
        if (heroNow().learned.slice(length).join() !== entry) throw new Error(`could not learn ${entry}`);
      }
      press('Escape');
      await frames(1);
    }
    await unlock(plan);
  });
}
