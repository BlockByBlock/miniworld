// Plays the Druid like a person who has read what the skills say, and not like an animal
// that forgot it was ever human. crypt-player.mjs fights with this in every Druid's games.
//
// The habits come from the rules, and not from what wins:
// - The grove only grows for a human, stays, and heals every body. So whoever is hurt goes
//   back to two feet to plant it, unless that is dangerous right now, and fights in it.
// - Every body has a health of its own. So a worn one is left for a better one, and a draft
//   is for when there is none, or for the last moment.
// - Nature is made for changing: roots for whoever leaves two feet, an animal that strikes
//   along for whoever comes back. So it is human to plant a grove, for as long as it is hurt
//   and can stand in one, and while it is still wild, and an animal in between. Whoever has
//   not learned Still Wild stays until the grove is gone. The other two paths are animals,
//   and human only to plant the grove, and for as long as they are still wild.
import { isInside } from '../../src/game/foes.js';
import { formsOpen } from '../../src/game/skill-tree.js';
import { WORLD_DATA } from '../../src/world-data.js';

const { druid } = WORLD_DATA.heroes.roster;
// The shares of somebody's health at which fight() in delve-route.js plants a zone, heals, and
// drinks, and the one below which the next two blows could be the last. An animal waits for
// longer than a human, because going to plant a grove costs it a few seconds on two feet.
const HURT = 0.8;
const HURT_ANIMAL = 0.65;
const WORN = 0.5;
const LAST_MOMENT = 0.3;
// Between two fights there is time to get well.
const RESTED = 0.9;
const GOOD_ENOUGH = 0.75;

// `core` is the game for runDelve(), with somebody at the keys who has these habits.
// `rest()` belongs after every fight.
export function playDruid(core, { branches = [0] } = {}) {
  const isHumanAtHeart = !druid.tree[branches[0]].forms;
  let isFighting = false;
  let isPlanting = false;
  let isWorthIt = false;

  // What there is to know about the hero right now.
  function look() {
    const { hero, player, effects } = core.describe();
    const { animal, fallen, vitality, zones, resting, changeWait, ancientWait } = effects;
    const shareOf = (body) => {
      if (body === animal) return player.hp / player.maxHp;
      return fallen[body] ? 0 : vitality[body ?? 'human'] ?? 1;
    };
    const isInGrove = zones.some(({ slot, own, x, z }) => slot === 'extra' && Math.hypot(x - player.x, z - player.z) <= own.radius);
    const isGroveReady = (animal === null ? player.cooldowns.extra : resting.human?.extra ?? 0) <= 0;
    // The ancient animal for a crowd or somebody big, and else the first one, as fight() does it.
    const animals = formsOpen(druid, hero.learned).filter(({ lasts }) => !lasts || (isWorthIt && ancientWait <= 0)).map(({ body }) => body).reverse();
    // Whoever can be wild again does not wait in the grove, unless the human still needs it.
    const staysHuman = isInGrove && (shareOf(null) < HURT || !hero.learned.includes('still_wild'));
    const isHumansTurn = effects.wildTimer > 0 || (isHumanAtHeart && (staysHuman || isGroveReady));
    return {
      animal, shareOf, isInGrove, isGroveReady,
      canChange: changeWait <= 0 && !effects.ultimate && !effects.prey && !effects.rampage && !effects.ram,
      better: (isHumansTurn ? [null, ...animals] : [...animals, null]).find((body) => shareOf(body) >= WORN),
    };
  }

  // Into another body, where null is the human.
  const become = (body, { animal }) => core.changeForm(body ?? animal).ok;

  function chooseBody({ player, standing, threats }) {
    const awake = standing.filter(({ dormant }) => !dormant);
    isWorthIt = awake.length > 2 || awake.some(({ boss, champion }) => boss || champion);
    const now = look();
    const { animal, shareOf, isGroveReady, better } = now;
    isPlanting &&= animal === null && isGroveReady;
    if (!now.canChange) return;
    const isCalm = !threats.some(({ shapes }) => shapes.some((shape) => isInside(player, shape)));
    const wantsGrove = isPlanting || shareOf(animal) < (animal === null ? HURT : HURT_ANIMAL);
    if (wantsGrove && isGroveReady && isCalm && (animal === null || shareOf(null) >= WORN)) {
      isPlanting = animal === null || become(null, now);
      return;
    }
    if (better !== undefined && better !== animal) become(better, now);
  }

  const habits = {
    ...core,
    // Whoever looks around in a fight picks a body first.
    describeFight(roomId) {
      if (roomId) {
        const view = core.describeFight(roomId);
        isFighting = !view.failed && view.standing.some(({ calledBy }) => !calledBy);
        if (isFighting) chooseBody(view);
      }
      return core.describeFight(roomId);
    },
    // fight() would pick a body here, and that has happened.
    changeForm: () => ({ ok: true }),
    // The first thing on two feet is the grove, also when it is for the animal.
    useAction(slot, targetId) {
      if (isPlanting && isFighting) {
        isPlanting = false;
        const outcome = core.useAction('extra', targetId);
        if (outcome.ok) return outcome;
      }
      return core.useAction(slot, targetId);
    },
    drink() {
      if (!isFighting) return { ok: false, reason: 'rests-instead' };
      const { animal, better, canChange, shareOf } = look();
      const isBetterOff = better !== undefined && better !== animal;
      return isBetterOff && (canChange || shareOf(animal) >= LAST_MOMENT) ? { ok: false, reason: 'changes-instead' } : core.drink();
    },
  };

  // The animals got half of theirs back, and the human only gets what grows in the grove.
  function rest() {
    const share = () => { const { player } = core.describe(); return player.hp / player.maxHp; };
    const now = look();
    if (now.animal !== null) become(null, now);
    if (share() < RESTED) core.tick(core.useAction('extra').recovery ?? 0);
    while (share() < RESTED && look().isInGrove) core.tick(0.5);
    while (share() < GOOD_ENOUGH && core.drink().ok);
  }

  return { core: habits, rest };
}
